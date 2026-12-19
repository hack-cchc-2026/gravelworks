#!/usr/bin/env bash
# Terraform logs and saved plans can contain sensitive metadata; keep them local
# to the ephemeral runner and never publish them as GitHub artifacts.
set -euo pipefail
umask 077
: "${RUNNER_TEMP:?}" "${TF_STATE_BUCKET:?}" "${DEPLOY_BRANCH:?}" "${GITHUB_SHA:?}"
private_dir=$(mktemp -d "${RUNNER_TEMP}/gravelworks-terraform.XXXXXX")
export TF_PRIVATE_DIR="$private_dir"
trap 'rm -rf "$private_dir"' EXIT
mode=${TF_MODE:-auto}
case "$mode" in
  auto) ;;
  plan-database|apply-database|plan-app|apply-app)
    [[ "$DEPLOY_BRANCH" == dev && "$PROJECT_ID" == gravelworks-dev &&
       "${GITHUB_EVENT_NAME:-}" == workflow_dispatch && "${TF_AUTO_APPLY:-}" == false ]] ||
      { echo 'Staged bootstrap requires the DEV workflow and automatic apply disabled.' >&2; exit 1; }
    if [[ "$mode" == apply-* ]]; then
      [[ "${TF_REVIEWED_PLAN:-}" =~ ^[0-9a-f]{64}$ ]] ||
        { echo 'A reviewed plan fingerprint is required.' >&2; exit 1; }
    fi ;;
  *) echo 'Unknown Terraform mode.' >&2; exit 1 ;;
esac
python3 scripts/ci/validate-tfvars.py
unset TF_BOOTSTRAP_CONFIG TF_APP_CONFIG

check_head() {
  local remote_sha
  remote_sha=$(git ls-remote --exit-code origin "refs/heads/${DEPLOY_BRANCH}" | cut -f1)
  [[ "$remote_sha" == "$GITHUB_SHA" ]] || { echo 'Branch advanced; refusing an outdated Terraform apply.' >&2; exit 1; }
}

run_private() {
  local name="$1"
  shift
  if ! "$@" >"${private_dir}/${name}.log" 2>&1; then
    echo "Terraform ${name} failed; run the plan locally with authorized credentials to inspect details." >&2
    # Emit only permission identifiers and HTTP status codes, never plan values.
    python3 - "${private_dir}/${name}.log" <<'PY_DIAGNOSTIC'
import re, sys
from pathlib import Path
log = Path(sys.argv[1]).read_text(errors="replace")
for permission in sorted(set(re.findall(r"\b[a-z][a-z0-9]*(?:\.[A-Za-z][A-Za-z0-9]*){2,}\b", log))):
    if permission.startswith(("billing.", "resourcemanager.", "iam.", "storage.", "serviceusage.", "iap.")):
        print("Permission mentioned:", permission, file=sys.stderr)
for code in sorted(set(re.findall(r"(?:Error|error) (40[0134])\b", log))):
    print("Google API HTTP status:", code, file=sys.stderr)
# Terraform reports the configuration address after each resource error.
# Emit only static resource types, not keys, principals, or resource values.
for kind in sorted(set(re.findall(r"(?m)^\s+with (?:module\.[A-Za-z0-9_-]+\.)*(google_[a-z0-9_]+)\.", log))):
    print("Terraform resource type:", kind, file=sys.stderr)
PY_DIAGNOSTIC
    exit 1
  fi
}

require_state() {
  local dir="$1" address="$2"
  if ! terraform -chdir="$dir" state show "$address" > /dev/null 2>&1; then
    echo "Required existing resource is not imported into Terraform state: ${address}" >&2
    exit 1
  fi
}

check_head
if [[ "$mode" == auto ]]; then
run_private bootstrap-init terraform -chdir=infra/bootstrap init -input=false -no-color -lockfile=readonly \
  -backend-config="bucket=${TF_STATE_BUCKET}" -backend-config="prefix=gravelworks/bootstrap/${DEPLOY_BRANCH}"
require_state infra/bootstrap google_storage_bucket.state
require_state infra/bootstrap google_service_account.terraform
require_state infra/bootstrap google_iam_workload_identity_pool_provider.terraform
require_state infra/bootstrap 'google_service_account_iam_member.federated[0]'
run_private bootstrap-plan terraform -chdir=infra/bootstrap plan -input=false -no-color -var-file="${private_dir}/bootstrap.tfvars.json" -out="${private_dir}/bootstrap.tfplan"
run_private bootstrap-show terraform -chdir=infra/bootstrap show -json "${private_dir}/bootstrap.tfplan"
python3 scripts/ci/check-terraform-plan.py "${private_dir}/bootstrap-show.log"
check_head
run_private bootstrap-apply terraform -chdir=infra/bootstrap apply -input=false -no-color "${private_dir}/bootstrap.tfplan"
fi

if [[ "$DEPLOY_BRANCH" == dev ]]; then app_dir=infra/terraform; else app_dir=infra/production; fi
run_private app-init terraform -chdir="$app_dir" init -input=false -no-color -lockfile=readonly -backend-config="bucket=${TF_STATE_BUCKET}"
for address in module.app.google_service_account.deployer module.app.google_iam_workload_identity_pool.github module.app.google_iam_workload_identity_pool_provider.github 'module.app.google_service_account_iam_member.github_deployer[0]'; do
  require_state "$app_dir" "$address"
done
targets=()
if [[ "$mode" != auto ]]; then
  stage=${mode#*-}
  python3 - "$private_dir/app.tfvars.json" "$stage" <<'PY_STAGE_CONFIG'
import json, sys
from pathlib import Path
path = Path(sys.argv[1])
config = json.loads(path.read_text())
if config["enable_service"] is not True:
    raise SystemExit("Existing gateway must remain enabled.")
if any(config.get(flag) is not False for flag in (
        "enable_assistant", "enable_openai", "enable_takeoff_cubicacion_job")):
    raise SystemExit("Initial DEV bootstrap requires model and Job flags disabled.")
if sys.argv[2] == "database":
    if config.get("enable_takeoff") or config.get("enable_gcs_uploads"):
        raise SystemExit("Database bootstrap must precede the app configuration stage.")
    config["enable_database"] = True
    path.write_text(json.dumps(config))
elif any(config.get(flag) is not True for flag in (
        "enable_database", "enable_gcs_uploads", "enable_takeoff")):
    raise SystemExit("Set the reviewed DEV app configuration before planning the app stage.")
PY_STAGE_CONFIG
  if [[ "$stage" == database ]]; then
    targets+=('-target=module.app.google_sql_database_instance.postgres[0]'
      '-target=module.app.google_sql_database.app[0]'
      '-target=module.app.google_secret_manager_secret.database_url')
  else
    require_state "$app_dir" 'module.app.google_sql_database_instance.postgres[0]'
    require_state "$app_dir" 'module.app.google_sql_database.app[0]'
    require_state "$app_dir" 'module.app.google_secret_manager_secret.database_url'
    [[ "$(gcloud sql instances describe gravelworks-postgres --project="$PROJECT_ID" --format='value(state)')" == RUNNABLE ]] ||
      { echo 'Cloud SQL is not ready.' >&2; exit 1; }
    # Cloud Run mounts :latest; merely having an older enabled version is insufficient.
    [[ "$(gcloud secrets versions describe latest --secret=gravelworks-database-url --project="$PROJECT_ID" --format='value(state)')" == ENABLED ]] ||
      { echo 'The latest database-url secret version must be enabled.' >&2; exit 1; }
    gateway_origin=$(gcloud run services describe gravelworks --project="$PROJECT_ID" --region="$REGION" --format='value(status.url)')
    python3 - "$private_dir/app.tfvars.json" "$gateway_origin" <<'PY_CORS'
import json, sys
if not sys.argv[2].startswith("https://") or sys.argv[2] not in json.load(open(sys.argv[1]))["browser_origins"]:
    raise SystemExit("Exact gateway origin missing from CORS configuration.")
PY_CORS
  fi
fi
run_private app-plan terraform -chdir="$app_dir" plan -input=false -no-color -var-file="${private_dir}/app.tfvars.json" -out="${private_dir}/app.tfplan" "${targets[@]}"
run_private app-show terraform -chdir="$app_dir" show -json "${private_dir}/app.tfplan"
python3 scripts/ci/check-terraform-plan.py "${private_dir}/app-show.log"
if [[ "$mode" != auto ]]; then
  fingerprint=$(python3 scripts/ci/dev-staged-plan.py "${private_dir}/app-show.log" "$stage" "$GITHUB_SHA")
  if [[ "$mode" == plan-* ]]; then
    echo 'Plan only. No apply executed; review the fingerprint and resource actions.'
    exit 0
  fi
  [[ "$fingerprint" == "$TF_REVIEWED_PLAN" ]] ||
    { echo 'Replanned changes differ from the reviewed fingerprint; refusing apply.' >&2; exit 1; }
fi
check_head
run_private app-apply terraform -chdir="$app_dir" apply -input=false -no-color "${private_dir}/app.tfplan"

if [[ "$mode" == apply-database ]]; then
  require_state "$app_dir" 'module.app.google_sql_database_instance.postgres[0]'
  require_state "$app_dir" 'module.app.google_sql_database.app[0]'
  require_state "$app_dir" 'module.app.google_secret_manager_secret.database_url'
  [[ "$(gcloud sql instances describe gravelworks-postgres --project="$PROJECT_ID" --format='value(state)')" == RUNNABLE ]] ||
    { echo 'Targeted apply completed but Cloud SQL is not ready.' >&2; exit 1; }
  echo 'DB state verified. Keep auto apply disabled until credentials and reviewed app config are ready.'
fi
printf 'Terraform configuration applied successfully.\n'
