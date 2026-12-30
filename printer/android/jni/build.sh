#!/usr/bin/env bash
# Fetches PDFium and builds the bridge to it (draw.c): ./jni/build.sh arm64-v8a armeabi-v7a, into build/lib. x86_64 is for
# pretend phones, and "host" builds one for this computer into build/host, which test/core.test.mjs uses.
# The phones need the Android NDK (ANDROID_NDK_HOME). GitHub's computers have it.
set -euo pipefail
cd "$(dirname "$0")/.."

# The same PDFium as in ../build.ps1. The sha256 is shown next to each file at GitHub.
tag=chromium%2F8244
declare -A sums=(
  [android-arm64]=96d482a85ab289643cc9ca611ac29087f0148857928ac3642d22d00bd70d0446
  [android-arm]=a0ba14cf7fdd7281006c5fcd1f527e209b9dea22a8b0779f802798c8cb3a4172
  [android-x64]=5f7b94c4f74868dcf87242053fc7b40afc4c8bf7f3d1426ee27700902ac3360d
  [linux-x64]=ad5d71bf468039425f6022ddcb1e4e30059dba4f5b72c65a22cd1f9b4d9aff44
)
declare -A names=([arm64-v8a]=android-arm64 [armeabi-v7a]=android-arm [x86_64]=android-x64 [host]=linux-x64)
declare -A compilers=([arm64-v8a]=aarch64-linux-android26-clang [armeabi-v7a]=armv7a-linux-androideabi26-clang [x86_64]=x86_64-linux-android26-clang)

for kind in "$@"; do
  name=${names[$kind]}
  pdfium=build/pdfium/$name
  mkdir -p "$pdfium"
  [[ -f $pdfium.tgz ]] || curl -fsSL "https://github.com/bblanchon/pdfium-binaries/releases/download/$tag/pdfium-$name.tgz" -o "$pdfium.tgz"
  echo "${sums[$name]}  $pdfium.tgz" | sha256sum -c --quiet
  tar -xzf "$pdfium.tgz" -C "$pdfium"
  flags="-shared -fPIC -O2 -Wall -Wextra -Werror -I$pdfium/include jni/draw.c -L$pdfium/lib -lpdfium"
  if [[ $kind == host ]]; then
    to=build/host
    java=$(dirname "$(dirname "$(readlink -f "$(command -v javac)")")")
    mkdir -p "$to"
    cc $flags -I"$java/include" -I"$java/include/linux" -Wl,-rpath,'$ORIGIN' -o "$to/libdraw.so"
  else
    to=build/lib/$kind
    bin=$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/linux-x86_64/bin
    mkdir -p "$to" build/assets
    cp "$pdfium/LICENSE" build/assets/pdfium-license.txt
    # Phones with Android 15 and later may have larger pages of memory (16 KB). A library that does not fit them does not load.
    "$bin/${compilers[$kind]}" $flags -Wl,-z,max-page-size=16384 -o "$to/libdraw.so"
    if [[ $kind != armeabi-v7a ]] && "$bin/llvm-readelf" -lW "$pdfium/lib/libpdfium.so" | awk '/LOAD/ && $NF != "0x4000" && $NF != "0x10000" { bad = 1 } END { exit !bad }'; then echo "This PDFium does not fit phones with 16 KB pages." >&2; exit 1; fi
  fi
  cp "$pdfium/lib/libpdfium.so" "$to/"
  # While Android loads a library it clears the rest of the last page. Pretend phones with 16 KB pages crash when that is
  # behind the end of the file.
  truncate -s %16384 "$to"/*.so
done
