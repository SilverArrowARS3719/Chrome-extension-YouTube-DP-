#!/bin/sh
# Builds dist/sidemark-<version>.zip, ready to upload to the Chrome Web Store.
set -e
cd "$(dirname "$0")/.."
version=$(node -p "require('./extension/manifest.json').version")
mkdir -p dist
rm -f "dist/sidemark-$version.zip"
(cd extension && zip -qr "../dist/sidemark-$version.zip" . -x '.*')
echo "dist/sidemark-$version.zip"
