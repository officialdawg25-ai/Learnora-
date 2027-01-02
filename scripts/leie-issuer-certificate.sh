#!/usr/bin/env bash
# www.saqa.org.za leaves out the public certificate that links its own to a trusted authority. This gets that certificate
# from its issuer and hands it over only if it is exactly the expected one and leads to a root this machine already trusts.
# Certificate checking stays on. If anything is off, nothing is written and SAQA simply stays unreachable.
set -euo pipefail
URL=http://crt.sectigo.com/SectigoPublicServerAuthenticationCAOVR36.crt
WANT='65:42:D1:76:BE:D5:0F:19:3C:0C:E2:97:AE:44:EC:D8:A0:A8:6B:EC:2E:DE:68:27:69:34:40:59:B4:E7:85:30'
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
curl -fsS -m 30 --retry 2 -o "$T/ca.der" "${LEIE_ISSUER_URL:-$URL}"
openssl x509 -inform DER -in "$T/ca.der" -out "$T/ca.pem"
[ "$(openssl x509 -in "$T/ca.pem" -noout -fingerprint -sha256 | cut -d= -f2)" = "$WANT" ] || { echo 'The issuer certificate is not the expected one. Not used.' >&2; exit 1; }
openssl verify "$T/ca.pem" >/dev/null
cp "$T/ca.pem" "$1"; echo 'The issuer certificate for SAQA was verified and is in use.'
