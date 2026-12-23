#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .private/build
case "$(uname)" in Darwin) set -- --no-xattrs --no-mac-metadata ;; *) set -- ;; esac
COPYFILE_DISABLE=1 tar "$@" -czf .private/build/toolbox.tar.gz server web modules miniprogram/catalog.json package.json
shasum -a 256 .private/build/toolbox.tar.gz
wc -c .private/build/toolbox.tar.gz
