#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Specify Android SDK directory}"
bt=${BUILD_TOOLS:-"$ANDROID_HOME/build-tools/35.0.0"}
jar=${ANDROID_JAR:-"$ANDROID_HOME/platforms/android-35/android.jar"}
out="$PWD/android/out"
mkdir -p "$out"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/classes"
npm run build
"$bt/aapt2" compile --dir android/res -o "$tmp/res.zip"
"$bt/aapt2" link -I "$jar" --manifest android/AndroidManifest.xml -A dist -o "$tmp/app.apk" "$tmp/res.zip"
if [ -n "${ECJ:-}" ]; then
 java -jar "$ECJ" -1.8 -proc:none -bootclasspath "$jar:$bt/core-lambda-stubs.jar" -d "$tmp/classes" android/AtlasActivity.java
else
 javac -source 8 -target 8 -bootclasspath "$jar:$bt/core-lambda-stubs.jar" -d "$tmp/classes" android/AtlasActivity.java
fi
"$bt/d8" --lib "$jar" --min-api 26 --output "$tmp" "$tmp"/classes/org/bodyatlas/mobile/*.class
(cd "$tmp"; zip -q app.apk classes.dex)
"$bt/zipalign" -f 4 "$tmp/app.apk" "$tmp/aligned.apk"
key="${ATLAS_KEYSTORE:-$HOME/.android/body-atlas-test.p12}"
if [[ -z "${ATLAS_KEYSTORE:-}" ]];then
 mkdir -p "$(dirname "$key")"
 export ATLAS_PASSWORD=android
 if [[ ! -f "$key" ]];then
 keytool -genkeypair -alias atlas -keystore "$key" -keyalg RSA -keysize 3072 -validity 9000 -storepass:env ATLAS_PASSWORD -dname "CN=Body Atlas Test"
 fi
fi
"$bt/apksigner" sign --ks "$key" --ks-pass env:ATLAS_PASSWORD --out "$out/Body-Atlas.apk" "$tmp/aligned.apk"
"$bt/apksigner" verify --verbose "$out/Body-Atlas.apk"
