#!/usr/bin/env bash
# Builds build/WeDesk-Printer.apk with the tools of the Android SDK and nothing else: ./build.sh [--debuggable]
# What draws PDF files comes from jni/build.sh and has to be in build/lib before. Without WEDESK_KEYSTORE the app gets a key
# that is thrown away. That is only good for tests: Android accepts an update only when it is signed with the same key.
set -euo pipefail
cd "$(dirname "$0")"
sdk=${ANDROID_HOME:-$HOME/Android/Sdk}
tools=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)
platform=$sdk/platforms/android-36
out=build/app
rm -rf "$out"
mkdir -p "$out/gen" "$out/classes" build/assets
echo "source $(node ../fingerprint.mjs android)" > build/assets/source.txt

"$tools/aapt2" compile --dir res -o "$out/res.zip"
"$tools/aapt2" link --manifest AndroidManifest.xml -I "$platform/android.jar" --java "$out/gen" -o "$out/app.apk" $([[ ${1:-} == --debuggable ]] && echo --debug-mode) -A build/assets -0 .txt "$out/res.zip"
find core app "$out/gen" -name '*.java' > "$out/sources"
javac --release 17 -encoding UTF-8 -Xlint:all,-options,-path,-serial,-deprecation,-classfile -Werror -cp "$platform/android.jar" -d "$out/classes" @"$out/sources"
find "$out/classes" -name '*.class' > "$out/class-files"
"$tools/d8" --release --min-api 26 --lib "$platform/android.jar" --output "$out" @"$out/class-files"
node test/api.mjs "$tools/dexdump" "$platform/data/api-versions.xml" "$out/classes.dex"

(cd "$out" && zip -q app.apk classes.dex)
if [[ -d build/lib ]]; then (cd build && zip -q -r app/app.apk lib); else
  echo "build/lib is missing: this app cannot print PDF files" >&2
  [[ ${1:-} == --debuggable ]] || exit 1
fi
"$tools/zipalign" -f -P 16 4 "$out/app.apk" "$out/aligned.apk"

if [[ -n ${WEDESK_KEYSTORE:-} ]]; then
  "$tools/apksigner" sign --ks "$WEDESK_KEYSTORE" ${WEDESK_KEYSTORE_PASSWORD:+--ks-pass env:WEDESK_KEYSTORE_PASSWORD} --out build/WeDesk-Printer.apk "$out/aligned.apk"
else
  echo "Signed with a key for tests only. Do not hand it out." >&2
  keytool -genkeypair -keystore "$out/test.jks" -storepass password -alias test -keyalg EC -validity 30 -dname "CN=Test only" 2>/dev/null
  "$tools/apksigner" sign --ks "$out/test.jks" --ks-pass pass:password --out build/WeDesk-Printer.apk "$out/aligned.apk"
fi
"$tools/apksigner" verify build/WeDesk-Printer.apk
"$tools/aapt2" dump badging build/WeDesk-Printer.apk | grep -E "^package|^native-code" || true
