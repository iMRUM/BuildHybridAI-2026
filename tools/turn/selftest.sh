#!/usr/bin/env bash
# Runs on the VM (see README): allocates on the local coturn with credentials signed like
# getIceServers does, then with a wrong password, which must be refused. Never prints the secret.
set -uo pipefail
HOST=$(curl -fsS -H "Metadata-Flavor: Google" http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/ip)
SECRET=$(sudo sed -n 's/^static-auth-secret=//p' /etc/turnserver.conf)
USERNAME="$(( $(date +%s) + 600 )):selftest"
CRED=$(printf '%s' "$USERNAME" | openssl dgst -sha1 -hmac "$SECRET" -binary | base64)
unset SECRET
try() { # $1 label, $2 password, extra args
  local out
  out=$(timeout 20 turnutils_uclient -y -c -n 1 -m 1 -l 50 "${@:3}" -u "$USERNAME" -w "$2" "$HOST" 2>&1)
  if grep -q "Total lost packets 0 (" <<<"$out" && ! grep -qiE "error|401|unauthori|cannot" <<<"$out"; then
    echo "$1: allocated and relayed"
  else
    echo "$1: refused ($(grep -iE "error|401|unauthori|cannot" <<<"$out" | head -1))"
  fi
}
try "UDP, signed credentials" "$CRED"
try "TCP, signed credentials" "$CRED" -t
try "UDP, wrong password" "bm90LXRoZS1yaWdodC1vbmU="
