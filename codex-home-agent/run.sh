#!/usr/bin/env bash
set -euo pipefail

export NODE_ENV=production
export ADDON_OPTIONS_PATH="${ADDON_OPTIONS_PATH:-/data/options.json}"
export BRIDGE_HOST="${BRIDGE_HOST:-0.0.0.0}"
export BRIDGE_PORT="${BRIDGE_PORT:-8099}"
export CODEX_HOME="${CODEX_HOME:-/data/codex}"

mkdir -p "${CODEX_HOME}"

exec node /app/dist/index.js
