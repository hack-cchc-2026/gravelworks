#!/usr/bin/env bash
# Terraform logs and saved plans can contain sensitive metadata; keep them local
# to the ephemeral runner and never publish them as GitHub artifacts.
set -euo pipefail
umask 077
: "${RUNNER_TEMP:?}" "${TF_STATE_BUCKET:?}" "${DEPLOY_BRANCH:?}" "${GITHUB_SHA:?}"
private_dir=$(mktemp -d "${RUNNER_TEMP}/gravelworks-terraform.XXXXXX")
export TF_PRIVATE_DIR="$private_dir"
python3 scripts/ci/validate-tfvars.py
unset TF_BOOTSTRAP_CONFIG TF_APP_CONFIG TF_BILLING_CONFIG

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

if [[ "$DEPLOY_BRANCH" == dev ]]; then app_dir=infra/terraform; else app_dir=infra/production; fi
run_private app-init terraform -chdir="$app_dir" init -input=false -no-color -lockfile=readonly -backend-config="bucket=${TF_STATE_BUCKET}"
for address in module.app.google_service_account.deployer module.app.google_iam_workload_identity_pool.github module.app.google_iam_workload_identity_pool_provider.github 'module.app.google_service_account_iam_member.github_deployer[0]'; do
  require_state "$app_dir" "$address"
done
run_private app-plan terraform -chdir="$app_dir" plan -input=false -no-color -var-file="${private_dir}/app.tfvars.json" -out="${private_dir}/app.tfplan"
run_private app-show terraform -chdir="$app_dir" show -json "${private_dir}/app.tfplan"
python3 scripts/ci/check-terraform-plan.py "${private_dir}/app-show.log"
check_head
run_private app-apply terraform -chdir="$app_dir" apply -input=false -no-color "${private_dir}/app.tfplan"

if [[ "${TF_BILLING_ENABLED:-false}" == true ]]; then
  run_private billing-init terraform -chdir=infra/billing init -input=false -no-color -lockfile=readonly -backend-config="bucket=${TF_STATE_BUCKET}"
  for address in google_pubsub_topic.budget google_pubsub_subscription.budget_worker google_pubsub_topic_iam_member.billing_publisher google_billing_budget.combined; do
    require_state infra/billing "$address"
  done
  run_private billing-plan terraform -chdir=infra/billing plan -input=false -no-color -var-file="${private_dir}/billing.tfvars.json" -out="${private_dir}/billing.tfplan"
  run_private billing-show terraform -chdir=infra/billing show -json "${private_dir}/billing.tfplan"
  python3 scripts/ci/check-terraform-plan.py "${private_dir}/billing-show.log"
  check_head
  run_private billing-apply terraform -chdir=infra/billing apply -input=false -no-color "${private_dir}/billing.tfplan"
fi
printf 'Terraform configuration applied successfully.\n'
