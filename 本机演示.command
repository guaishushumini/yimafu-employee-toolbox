#!/bin/zsh
cd "$(dirname "$0")" || exit 1
export PATH="/Applications/ChatGPT.app/Contents/Resources:$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
unset TOOLBOX_CONFIG
export PORT=8788
if curl --max-time 2 -sf http://127.0.0.1:8788/api/mode -H "Content-Type: application/json" -d '{}' | grep -q '"demo":true'; then
  open -a 'Google Chrome' http://127.0.0.1:8788/
  exit 0
fi
(sleep 1; open -a 'Google Chrome' http://127.0.0.1:8788/) &
exec node server/start.cjs
