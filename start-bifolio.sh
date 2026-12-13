#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[Bifolio] Node.js not found. Please install Node.js 20+: https://nodejs.org/"
  exit 1
fi

exec node "./scripts/launch.mjs" "$@"
