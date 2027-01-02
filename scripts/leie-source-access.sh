#!/usr/bin/env bash
# Does each official site answer a normal, verified request from this machine? Reads front pages only and stores nothing.
# When a site leaves out its intermediate certificate, this does what a browser does: it fetches the one named in the
# site's own certificate, and uses it only if it verifies against the roots this machine already trusts.
set -uo pipefail
UA='EducationSourceMonitor/1.0'; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
ask() { curl -sS -m 40 -A "$UA" -o /dev/null -w '%{http_code}' "$@" 2>"$T/err" || true; }
for host in www.education.gov.za www.umalusi.org.za www.saqa.org.za www.edu.limpopo.gov.za; do
  code=$(ask "https://$host/"); echo "$host: HTTPS answer $code. $(head -c 200 "$T/err" | tr '\n' ' ')"
  [ "$code" = 000 ] || continue
  openssl s_client -connect "$host:443" -servername "$host" </dev/null 2>/dev/null | openssl x509 -out "$T/leaf.pem" 2>/dev/null || { echo "  No certificate was offered."; continue; }
  openssl x509 -in "$T/leaf.pem" -noout -issuer -enddate | sed 's/^/  /'
  aia=$(openssl x509 -in "$T/leaf.pem" -noout -text | sed -n 's/.*CA Issuers - URI://p' | head -1)
  [ -n "$aia" ] || { echo "  The certificate names no issuer address."; continue; }
  echo "  Issuer certificate at: $aia"
  curl -sS -m 30 -A "$UA" -o "$T/mid.der" "$aia" || continue
  openssl x509 -inform DER -in "$T/mid.der" -out "$T/mid.pem" 2>/dev/null || openssl x509 -in "$T/mid.der" -out "$T/mid.pem" || continue
  # Partial chains are not allowed, so this passes only when it leads to a root the machine trusts.
  openssl verify "$T/mid.pem" && openssl verify -untrusted "$T/mid.pem" -verify_hostname "$host" "$T/leaf.pem" || { echo "  It does not verify. Not used."; continue; }
  openssl x509 -in "$T/mid.pem" -noout -subject -fingerprint -sha256 -enddate | sed 's/^/  /'
  cat /etc/ssl/certs/ca-certificates.crt "$T/mid.pem" > "$T/ca.pem"
  echo "  With the verified issuer certificate: HTTPS answer $(ask --cacert "$T/ca.pem" "https://$host/")"
done
