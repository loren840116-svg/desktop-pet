#!/usr/bin/env bash
# Builds the three installers into dist/:  bash tools/build.sh
# Needs: node, npm, zip. The Windows icon is set with resedit (no Wine needed).
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT=$PWD
node tools/manifest.mjs --keep
rm -rf app/web && cp -r web app/web
cd app
[ -d node_modules ] || npm install --no-audit --no-fund >/dev/null
rm -rf out
for t in "win32 x64" "darwin arm64" "darwin x64"; do
  set -- $t
  npx electron-packager . DesktopPet --platform=$1 --arch=$2 --out=out --overwrite --icon=icon \
    --ignore='^/out' --ignore='icon\.png$' --ignore='^/node_modules' --prune=true >/dev/null
done
node "$ROOT/tools/seticon.cjs" out/DesktopPet-win32-x64/DesktopPet.exe icon.ico
mkdir -p "$ROOT/dist" && rm -f "$ROOT"/dist/*.zip
(cd out && zip -qr9 "$ROOT/dist/DesktopPet-Windows.zip" DesktopPet-win32-x64)
(cd out/DesktopPet-darwin-arm64 && zip -qry9 "$ROOT/dist/DesktopPet-Mac-AppleSilicon.zip" DesktopPet.app)
(cd out/DesktopPet-darwin-x64 && zip -qry9 "$ROOT/dist/DesktopPet-Mac-Intel.zip" DesktopPet.app)
ls -la "$ROOT/dist"
