#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .private/build
if ! curl -fsS --max-time 1 "http://127.0.0.1:${TRAINING_WORKBENCH_PORT:-8790}/api/state" >/dev/null 2>&1; then
  nohup node workbench/server.cjs > .private/build/training-workbench.log 2>&1 &
  sleep 1
fi
open "http://127.0.0.1:${TRAINING_WORKBENCH_PORT:-8790}"
