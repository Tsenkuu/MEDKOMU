#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -f .env ]; then node scripts/setup.mjs; fi
docker compose up -d --build
docker compose ps
