#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
sdk=${ANDROID_HOME:-$HOME/Library/Android/sdk}
bt="$sdk/build-tools/37.0.0"
jar="$sdk/platforms/android-37.0/android.jar"
out="$PWD/build/android"
mkdir -p "$out"/{classes,res/drawable-nodpi}
cp public/pwa-192x192.png "$out/res/drawable-nodpi/icon.png"
"$bt/aapt2" compile --dir "$out/res" -o "$out/resources.zip"
"$bt/aapt2" link -o "$out/base.apk" -I "$jar" --manifest mobile/android/AndroidManifest.xml "$out/resources.zip"
javac -source 8 -target 8 -bootclasspath "$jar:$bt/core-lambda-stubs.jar" -d "$out/classes" mobile/android/Notebook.java
"$bt/d8" --min-api 26 --lib "$jar" --output "$out" "$out"/classes/app/jottinglabs/notes/*.class
(cd "$out" && zip -q base.apk classes.dex)
"$bt/zipalign" -f 4 "$out/base.apk" "$out/aligned.apk"
mkdir -p .jottinglabs-debug
key="$PWD/.jottinglabs-debug/debug.keystore"
if [ ! -f "$key" ]; then
  keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias androiddebugkey -dname "CN=Android Debug" -keyalg RSA -validity 3650
fi
"$bt/apksigner" sign --ks "$key" --ks-pass pass:android --out "$out/Jottings-debug.apk" "$out/aligned.apk"
"$bt/apksigner" verify --verbose "$out/Jottings-debug.apk"
