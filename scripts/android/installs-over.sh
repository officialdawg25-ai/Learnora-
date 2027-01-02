#!/usr/bin/env bash
# Would the new APK install over the published one? Used before publishing: installs-over.sh NEW.apk PUBLISHED.apk
# Once an APK with the permanent key is published, only that key may replace it.
set -euo pipefail
BT=${BUILD_TOOLS:-$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)}; PIN=$(tr -d '[:space:]:' < "$(dirname "$0")/../../android/signing-certificate.sha256" | tr 'A-F' 'a-f')
cert() { "$BT/apksigner" verify --print-certs "$1" | sed -n 's/.*certificate SHA-256 digest: //p' | head -1; }
code() { "$BT/aapt2" dump badging "$1" | sed -n "s/^package:.*versionCode='\([0-9]*\)'.*/\1/p"; }
new=$(cert "$1"); [ -n "$new" ] || { echo 'The new APK is not signed.' >&2; exit 1; }
if [ ! -s "${2:-}" ]; then echo 'Nothing is published yet.'; exit 0; fi
old=$(cert "$2")
if [ "$old" = "$new" ]; then
  [ "$(code "$1")" -gt "$(code "$2")" ] || { echo 'The new version number is not higher than the published one.' >&2; exit 1; }
  echo 'Installs over the published APK: same key, higher version.'
elif [ "$old" = "$PIN" ]; then echo 'The published APK has the permanent key and this one does not. Not published.' >&2; exit 1
else echo 'The published APK had a one-off key, so this one needs it uninstalled first.'; fi
