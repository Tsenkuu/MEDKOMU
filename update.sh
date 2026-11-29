#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if command -v node >/dev/null 2>&1; then
  node scripts/update.mjs "$@"
  exit 0
fi

git fetch origin --tags --prune
LATEST_TAG="$(git tag -l 'v*' --sort=-v:refname | head -n 1 || true)"
if [ -n "$LATEST_TAG" ]; then
  git checkout "$LATEST_TAG"
else
  git pull --ff-only
fi

bash backup.sh
docker compose build
docker compose up -d --remove-orphans=false
docker compose ps
