#!/usr/bin/env bash
# Tests for tools/check-secrets.sh
set -u
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/check-secrets.sh"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fail=0
expect() { # expect <exit> <name> <content>
  printf '%s\n' "$3" > "$tmp/$2.txt"
  bash "$script" "$tmp/$2.txt" >/dev/null 2>&1; got=$?
  if [ "$got" -eq "$1" ]; then echo "ok   $2"; else echo "FAIL $2 (exit $got, want $1)"; fail=1; fi
}
expect 1 uuid_flagged       'token = "123a4567-b89c-12d3-e456-789012345678"'
expect 1 uuid_upper_flagged 'TOKEN=123A4567-B89C-12D3-E456-789012345678'
expect 1 email_flagged      'supportEmail: "someone@example.org"'
expect 0 apikey_allowed     'apiKey: "AIzaSyExampleExampleExampleExample00"'
expect 0 noreply_allowed    'Co-Authored-By: Claude <noreply@anthropic.com>'
# --staged mode: only added lines in the index are scanned
repo="$tmp/repo"; git init -q "$repo"
printf 'a@b.co\n' > "$repo/old.txt"; git -C "$repo" add old.txt
git -C "$repo" -c user.name=t -c user.email=t@t.t commit -qm init
printf 'clean line\n' > "$repo/new.txt"; git -C "$repo" add new.txt
(cd "$repo" && bash "$script" --staged >/dev/null 2>&1); got=$?
[ "$got" -eq 0 ] && echo "ok   staged_clean" || { echo "FAIL staged_clean (exit $got)"; fail=1; }
printf 'x=123a4567-b89c-12d3-e456-789012345678\n' >> "$repo/new.txt"; git -C "$repo" add new.txt
(cd "$repo" && bash "$script" --staged >/dev/null 2>&1); got=$?
[ "$got" -eq 1 ] && echo "ok   staged_uuid_flagged" || { echo "FAIL staged_uuid_flagged (exit $got)"; fail=1; }
exit $fail
