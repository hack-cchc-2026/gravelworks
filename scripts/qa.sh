#!/usr/bin/env bash
# QA of the repo. Usage: scripts/qa.sh [nivel] [args de vitest]
#   rapido   : typecheck + unit tests
#   completo : rapido + lint + production build
#   estatica : typecheck + lint          (CI: job «frontend»)
#   pruebas  : unit tests; extra args go to vitest, e.g. --shard=1/3   (CI: job «pruebas», por shards)
#   build    : production build          (CI: job «frontend»; no repite el typecheck)
# Stops at the first failure. Anything that could not run is reported, never skipped silently.
set -euo pipefail
NIVEL="${1:-rapido}"
[ $# -gt 0 ] && shift
VITEST_ARGS=("$@")
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
paso() { printf '\n▶ %s\n' "$1"; }

case "$NIVEL" in
  rapido|completo|estatica|pruebas|build) ;;
  *) echo "  ✗ nivel desconocido: $NIVEL (rapido|completo|estatica|pruebas|build)"; exit 2 ;;
esac

if [ ! -f "$RAIZ/frontend/package.json" ]; then
  echo "frontend/ does not exist yet: nothing to check."
  exit 0
fi

cd "$RAIZ/frontend"
if [ ! -d node_modules ]; then
  echo "  ✗ missing dependencies: run 'npm ci' in frontend/"; exit 1
fi

if [[ "$NIVEL" =~ ^(rapido|completo|estatica)$ ]]; then
  paso "frontend: typecheck"
  npm run --silent typecheck
  ok "typecheck"
fi

if [[ "$NIVEL" =~ ^(rapido|completo|pruebas)$ ]]; then
  paso "frontend: tests"
  npm run --silent test -- ${VITEST_ARGS[@]+"${VITEST_ARGS[@]}"}
  ok "tests"
fi

if [[ "$NIVEL" =~ ^(completo|estatica)$ ]]; then
  paso "frontend: lint"
  npm run --silent lint
  ok "lint"
fi

if [[ "$NIVEL" =~ ^(completo|build)$ ]]; then
  paso "frontend: build"
  # `npm run build` also runs `tsc -b`; the typecheck above already did, so only Vite runs here.
  npx --no-install vite build
  ok "build"
fi
printf '\n\033[32mqa %s passed\033[0m\n' "$NIVEL"
