#!/usr/bin/env bash
# Flags UUID-shaped strings (e.g. App Check debug tokens) and email addresses.
# Usage: check-secrets.sh --staged        scan lines added in the staged diff
#        check-secrets.sh <file>...       scan whole files
# Exit 1 and print matches when something is found, else exit 0.
set -u
uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
email='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
pattern="($uuid|$email)"
allow='noreply@anthropic\.com'
skip_path='([.]lock$|package-lock[.]json$|tools/check-secrets[.]test[.]sh$)'

filter() { grep -E -i "$pattern" | grep -E -i -v "$allow"; }

found=0
if [ "${1:-}" = "--staged" ]; then
  out="$(git diff --cached -U0 --no-color | awk -v skip="$skip_path" '
    /^\+\+\+ / { f=substr($0,7); keep = (f !~ skip); next }
    /^\+/ && keep { print f ": " substr($0,2) }' | filter)"
  [ -n "$out" ] && { printf '%s\n' "$out"; found=1; }
else
  for f in "$@"; do
    if printf '%s' "$f" | grep -Eq "$skip_path"; then continue; fi
    out="$(filter < "$f" | sed "s|^|$f: |")"
    [ -n "$out" ] && { printf '%s\n' "$out"; found=1; }
  done
fi
[ "$found" -eq 1 ] && echo "check-secrets: possible secret or PII found" >&2
exit $found
