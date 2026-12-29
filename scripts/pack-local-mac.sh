#!/bin/bash
# Offline development build from a previously cached Apple Silicon Electron SDK.
set -eu
cd "$(dirname "$0")/.."
test -f dist/index.html
archive=${1:-$(find "$HOME/Library/Caches/electron" -name 'electron-v45.6.2-darwin-arm64.zip' -print -quit)}
test -f "$archive" || { echo "Supply a local Electron arm64 zip"; exit 1; }
mkdir -p release-desktop
out=$(mktemp -d release-desktop/local.XXXXXX)
ditto -x -k "$archive" "$out"
app="$out/Jottings.app"
mv "$out/Electron.app" "$app"
res="$app/Contents/Resources"
mv "$res/default_app.asar" "$out/default_app.asar"
mkdir -p "$res/app"
cp -R electron dist "$res/app/"
printf '%s\n' '{"name":"jottings","productName":"Jottings","version":"2.0.0","main":"electron/main.cjs"}' > "$res/app/package.json"
printf '%s\n' '{"apiOrigin":null}' > "$res/app/electron/desktop-config.json"
cp "$out/LICENSE" "$out/LICENSES.chromium.html" "$res/"
plutil -replace CFBundleIdentifier -string com.unison.jottinglabs.local "$app/Contents/Info.plist"
plutil -replace CFBundleName -string Jottings "$app/Contents/Info.plist"
plutil -replace CFBundleDisplayName -string Jottings "$app/Contents/Info.plist"
version=$(node -p 'require("./package.json").version')
plutil -replace CFBundleShortVersionString -string "$version" "$app/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$version" "$app/Contents/Info.plist"
icons="$out/Jottings.iconset"
mkdir "$icons"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" public/pwa-512x512.png --out "$icons/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z "$double" "$double" public/pwa-512x512.png --out "$icons/icon_${size}x${size}@2x.png" >/dev/null
done
# Store the PNG representations directly in an ICNS container.
node - "$icons" "$res/Jottings.icns" <<'NODE'
const fs = require('node:fs');
const [, , folder, target] = process.argv;
function chunk(type, data) {
  const header = Buffer.alloc(8);
  header.write(type);
  header.writeUInt32BE(data.length + 8, 4);
  return Buffer.concat([header, data]);
}
const entries = [16,32,128,256,512].flatMap((n,i) =>
  [['icp4','icp5','ic07','ic08','ic09'][i], ['ic11','ic12','ic13','ic14','ic10'][i]]
    .map((type,retina)=>chunk(type,fs.readFileSync(folder+'/icon_'+n+'x'+n+(retina?'@2x':'')+'.png'))));
fs.writeFileSync(target,chunk('icns',Buffer.concat(entries)));
NODE
plutil -replace CFBundleIconFile -string Jottings.icns "$app/Contents/Info.plist"
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
echo "$app"
