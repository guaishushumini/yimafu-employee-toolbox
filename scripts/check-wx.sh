#!/bin/bash
set -eu
cd "${1:-$(dirname "$0")/../miniprogram}"
cc=/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
"$cc/wcc" $(find . -name '*.wxml') -o "$out/wxml.js"
"$cc/wcsc" ./app.wxss $(find ./pages ./modules -name '*.wxss') -o "$out/wxss.js"
for file in $(find . -name '*.js'); do node --check "$file"; done
for file in $(find . -name '*.json'); do node -e 'JSON.parse(require("node:fs").readFileSync(process.argv[1],"utf8"))' "$file"; done
echo '微信模板、样式、脚本与配置检查通过'
