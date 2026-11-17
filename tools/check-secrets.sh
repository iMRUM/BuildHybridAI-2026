#!/usr/bin/env bash
# Flags UUID-shaped strings (e.g. App Check debug tokens) and email addresses.
# Usage: check-secrets.sh --staged        scan lines added in the staged diff
#        check-secrets.sh <file>...       scan whole files
# Exit 1 and print matches when something is found, 0 when clean,
# 2 on usage errors (no arguments, unreadable file).
set -u
uuid='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
email='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
pattern="($uuid|$email)"
# Allowed tokens are removed before matching, so other hits on the same line still count.
allow='noreply@anthropic\.com|[A-Za-z0-9._%+-]+@example\.(com|org|net)'
skip_path='([.]lock$|package-lock[.]json$|tools/check-secrets[.]test[.]sh$)'

# Reads lines on stdin, prints the original lines that still match after allowed tokens are removed.
filter() {
  local input nums n
  input="$(cat)"
  nums="$(printf '%s\n' "$input" | sed -E "s/($allow)//Ig" | grep -n -E -i "$pattern" | cut -d: -f1)"
  for n in $nums; do printf '%s\n' "$input" | sed -n "${n}p"; done
}

if [ $# -eq 0 ]; then
  echo "usage: check-secrets.sh --staged | <file>..." >&2
  exit 2
fi

found=0
if [ "${1:-}" = "--staged" ]; then
  out="$(git diff --cached -U0 --no-color | awk -v skip="$skip_path" '
    /^\+\+\+ / { f=substr($0,7); keep = (f !~ skip); next }
    /^\+/ && keep { print f ": " substr($0,2) }' | filter)"
  [ -n "$out" ] && { printf '%s\n' "$out"; found=1; }
else
  for f in "$@"; do
    if printf '%s' "$f" | grep -Eq "$skip_path"; then continue; fi
    [ -r "$f" ] || { echo "check-secrets: cannot read $f" >&2; exit 2; }
    out="$(filter < "$f" | awk -v f="$f" '{ print f ": " $0 }')"
    [ -n "$out" ] && { printf '%s\n' "$out"; found=1; }
  done
fi
[ "$found" -eq 1 ] && echo "check-secrets: possible secret or PII found" >&2
exit $found
