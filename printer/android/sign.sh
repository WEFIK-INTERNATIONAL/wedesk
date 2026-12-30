#!/usr/bin/env bash
# Signs the app that GitHub has built and puts it into public/: ./sign.sh [APK]
# The key is made the first time, in ~/wedesk-printer.jks. It asks for the password and keeps it nowhere.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
app=${1:-$here/build/unsigned/aligned.apk}
key=${WEDESK_KEYSTORE:-$HOME/wedesk-printer.jks}
out=$here/../../public/WeDesk-Printer.apk
tools=$(ls -d "${ANDROID_HOME:-$HOME/Android/Sdk}"/build-tools/* | sort -V | tail -1)
[[ -f $app ]] || { echo "There is no app to sign: $app" >&2; exit 1; }
if [[ ! -f $key ]]; then
  echo "First the key of the app. Think of a password with 6 or more letters and numbers, and write it down."
  echo "You do not see it while you type."
  (umask 077 && keytool -genkeypair -keystore "$key" -alias wedesk -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=WeDesk Printer")
fi
echo "Now the same password once more, to sign the app."
"$tools/apksigner" sign --ks "$key" --v4-signing-enabled false --out "$out" "$app"
"$tools/apksigner" verify "$out"
echo "Done. The app is signed. Keep $key and the password in two safe places that are not this computer."
