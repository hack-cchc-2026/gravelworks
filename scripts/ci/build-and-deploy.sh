#!/usr/bin/env bash
# Invoked only by a trusted branch workflow after Google OIDC authentication.
set -euo pipefail
: "${PROJECT_ID:?}" "${REGION:?}" "${GITHUB_SHA:?}" "${GITHUB_OUTPUT:?}" "${RUNNER_TEMP:?}" "${DEPLOY_BRANCH:?}" "${DEPLOY_ENABLED:?}"

[[ "$PROJECT_ID" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]] || { echo 'Invalid project ID.' >&2; exit 1; }
[[ "$REGION" =~ ^[a-z]+(-[a-z0-9]+)+[0-9]$ ]] || { echo 'Invalid region.' >&2; exit 1; }
[[ "$GITHUB_SHA" =~ ^[0-9a-f]{40}$ ]] || { echo 'Invalid commit SHA.' >&2; exit 1; }
[[ "$DEPLOY_BRANCH" == dev || "$DEPLOY_BRANCH" == main ]] || { echo 'Invalid deployment branch.' >&2; exit 1; }
[[ "$DEPLOY_ENABLED" == true || "$DEPLOY_ENABLED" == false ]] || { echo 'Deployment setting must be true or false.' >&2; exit 1; }
BACKEND_SRC="${BACKEND_SRC:-backend}"
[[ "$BACKEND_SRC" == backend || "$BACKEND_SRC" == .external/takeoff/backend ]] || { echo 'Invalid backend source.' >&2; exit 1; }
[[ -d "$BACKEND_SRC" ]] || { echo 'Backend source is missing.' >&2; exit 1; }

registry="${REGION}-docker.pkg.dev"
repository="${registry}/${PROJECT_ID}/gravelworks/app"
metadata="${RUNNER_TEMP}/gravelworks-build-metadata.json"
gcloud auth configure-docker "$registry" --quiet
docker buildx build --platform linux/amd64 --build-arg "BACKEND_SRC=${BACKEND_SRC}" --tag "${repository}:git-${GITHUB_SHA}" --push --metadata-file "$metadata" .
digest=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["containerimage.digest"])' "$metadata")
[[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || { echo 'Build did not return a valid image digest.' >&2; exit 1; }

# Do not deploy an older queued build after the branch has advanced.
head_sha=$(git ls-remote --exit-code origin "refs/heads/${DEPLOY_BRANCH}" | cut -f1)
[[ "$head_sha" == "$GITHUB_SHA" ]] || { echo 'Branch advanced; refusing to deploy an outdated image.' >&2; exit 1; }
image="${repository}@${digest}"
if [[ "$DEPLOY_ENABLED" == true ]]; then
  python3 scripts/ci/verify-iap.py
  gcloud run services update gravelworks --project="$PROJECT_ID" --region="$REGION" --image="$image" --quiet
  python3 scripts/ci/verify-iap.py
else
  echo "Image built and published; automatic deployment is disabled."
fi
printf 'image=%s\n' "$image" >> "$GITHUB_OUTPUT"
