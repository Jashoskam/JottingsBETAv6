#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
sdk=iphonesimulator
app=build/ios/Jottings.app
target="$(uname -m)-apple-ios17.0-simulator"
if [ "${1:-}" = device ]; then
  sdk=iphoneos
  app=build/ios-unsigned/Jottings.app
  target=arm64-apple-ios17.0
fi
mkdir -p "$app"
cp mobile/ios/Info.plist "$app/"
export SDKROOT=$(xcrun --sdk "$sdk" --show-sdk-path)
xcrun --sdk "$sdk" swiftc -parse-as-library -sdk "$SDKROOT" -target "$target" -module-cache-path "$PWD/build/swift-cache" mobile/ios/Jottings.swift -o "$app/Jottings"
if [ "$sdk" = iphonesimulator ]; then
  codesign --force --sign - "$app"
  codesign --verify "$app"
fi
