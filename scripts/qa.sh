#!/usr/bin/env bash
# QA of the repo. Usage: scripts/qa.sh [rapido|completo]   (default: rapido)
#   rapido   : frontend typecheck + unit tests
#   completo : rapido + lint + production build
# Stops at the first failure. Anything that could not run is reported, never skipped silently.
set -euo pipefail
NIVEL="${1:-rapido}"
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
paso() { printf '\n▶ %s\n' "$1"; }

if [ ! -f "$RAIZ/frontend/package.json" ]; then
  echo "frontend/ does not exist yet: nothing to check."
  exit 0
fi

cd "$RAIZ/frontend"
if [ ! -d node_modules ]; then
  echo "  ✗ missing dependencies: run 'npm ci' in frontend/"; exit 1
fi

paso "frontend: typecheck"
npm run --silent typecheck
ok "typecheck"

paso "frontend: tests"
npm run --silent test
ok "tests"

if [ "$NIVEL" = "completo" ]; then
  paso "frontend: lint"
  npm run --silent lint
  ok "lint"
  paso "frontend: build"
  npm run --silent build
  ok "build"
fi
printf '\n\033[32mqa %s passed\033[0m\n' "$NIVEL"
