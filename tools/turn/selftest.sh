#!/usr/bin/env bash
# Runs on the VM (see README): allocates on the local coturn with credentials signed like
# getIceServers does, then with a wrong password, which must be refused. Never prints the secret and
# never passes it on a command line. Exits 0 only if every check gives the expected result.
set -uo pipefail
HOST=$(curl -fsS -H "Metadata-Flavor: Google" http://metadata.google.internal/computeMetadata/v1/instance/network-interfaces/0/ip)
# coturn applies user-quota to the part after the colon: a unique name per run keeps a rerun within
# the allocation lifetime from hitting the quota.
USERNAME="$(( $(date +%s) + 600 )):selftest-$$"
# The secret goes from the config file to python on stdin: never in a variable or in argv.
CRED=$(sudo sed -n 's/^static-auth-secret=//p' /etc/turnserver.conf | python3 -c '
import base64, hashlib, hmac, sys
secret = sys.stdin.readline().rstrip("\n")
print(base64.b64encode(hmac.new(secret.encode(), sys.argv[1].encode(), hashlib.sha1).digest()).decode())
' "$USERNAME")
FAIL=0
try() { # $1 label, $2 expected (allow|refuse), $3 password, extra args
  local out got
  out=$(timeout 20 turnutils_uclient -y -c -n 1 -m 1 -l 50 "${@:4}" -u "$USERNAME" -w "$3" "$HOST" 2>&1)
  if grep -q "Total lost packets 0 (" <<<"$out" && ! grep -qiE "error|401|unauthori|cannot" <<<"$out"; then
    got=allow
    echo "$1: allocated and relayed"
  else
    got=refuse
    echo "$1: refused ($(grep -iE "error|401|unauthori|cannot" <<<"$out" | head -1))"
  fi
  if [ "$got" != "$2" ]; then
    echo "  ^ expected $2"
    FAIL=$((FAIL + 1))
  fi
}
try "UDP, signed credentials" allow "$CRED"
try "TCP, signed credentials" allow "$CRED" -t
try "UDP, wrong password" refuse "bm90LXRoZS1yaWdodC1vbmU="
if [ "$FAIL" -eq 0 ]; then
  echo PASS
else
  echo "FAIL ($FAIL)"
  exit 1
fi
