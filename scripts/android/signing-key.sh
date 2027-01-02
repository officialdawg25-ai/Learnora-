#!/usr/bin/env bash
# Prepares the key that signs the Android app, and writes its settings to $GITHUB_ENV.
# With the owner's permanent key (two GitHub secrets, docs/operations/android.md) every build installs over the last one.
# The key must be the one named in android/signing-certificate.sha256: a wrong or damaged key stops the build.
# Without the secrets a one-off key is made, as before, and the release notes say so.
set -euo pipefail
KS="$RUNNER_TEMP/learnora.jks"; PIN=$(tr -d '[:space:]:' < "$(dirname "$0")/../../android/signing-certificate.sha256" | tr 'a-f' 'A-F'); umask 077; rm -f "$KS"
if [ -n "${KEYSTORE_B64:-}" ] || [ -n "${KS_PASS:-}" ]; then
  [ -n "${KEYSTORE_B64:-}" ] && [ -n "${KS_PASS:-}" ] || { echo 'Only one of ANDROID_KEYSTORE_BASE64 and ANDROID_KEYSTORE_PASSWORD is set. Both are needed.' >&2; exit 1; }
  printf '%s' "$KEYSTORE_B64" | tr -d '[:space:]' | base64 -d > "$KS" 2>/dev/null || { echo 'ANDROID_KEYSTORE_BASE64 was not copied completely.' >&2; exit 1; }
  ALIAS=${KEY_ALIAS:-learnora}; PASS=$KS_PASS; KEYPASS=${KEY_PASS:-$KS_PASS}; SIGNING=stable
  P="$PASS" keytool -list -keystore "$KS" -storepass:env P -alias "$ALIAS" >/dev/null 2>&1 || { echo 'The key could not be opened. Check ANDROID_KEYSTORE_PASSWORD, and that ANDROID_KEYSTORE_BASE64 was copied completely.' >&2; exit 1; }
  GOT=$(P="$PASS" keytool -exportcert -keystore "$KS" -storepass:env P -alias "$ALIAS" 2>/dev/null | sha256sum | cut -d' ' -f1 | tr 'a-f' 'A-F')
  [ "$GOT" = "$PIN" ] || { echo 'This is not the permanent Learnora key. Phones would refuse the update, so nothing was built.' >&2; exit 1; }
else
  PASS=$(openssl rand -hex 16); KEYPASS=$PASS; ALIAS=learnora; SIGNING=per-build; echo "::add-mask::$PASS"
  P="$PASS" keytool -genkeypair -keystore "$KS" -storepass:env P -keypass:env P -alias "$ALIAS" -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Learnora preview' -noprompt
fi
{ echo "LEARNORA_KEYSTORE=$KS"; echo "LEARNORA_KEYSTORE_PASSWORD=$PASS"; echo "LEARNORA_KEY_ALIAS=$ALIAS"; echo "LEARNORA_KEY_PASSWORD=$KEYPASS"; echo "SIGNING=$SIGNING"; } >> "$GITHUB_ENV"
echo "Signing: $SIGNING"
