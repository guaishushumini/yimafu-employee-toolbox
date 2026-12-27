#!/bin/sh
set -eu
cd "$(dirname "$0")/../web/shop"
# Fixed public source files only. Never include a local IDE's private settings.
out="../assets/alipay-shop.zip"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
COPYFILE_DISABLE=1 zip -qX "$tmp/shop.zip" app.js app.json ext.json mini.project.json catalog.js shops.jpg devices.jpg services.jpg pages/home/index.js pages/home/index.axml pages/home/index.acss
mv "$tmp/shop.zip" "$out"
