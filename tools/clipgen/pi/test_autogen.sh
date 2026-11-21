#!/usr/bin/env bash
# Offline tests for tools/clipgen/pi/autogen.sh (fake gcloud, genbatch and systemctl).
#   bash tools/clipgen/pi/test_autogen.sh
set -u
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fail=0
ok() { echo "ok   $1"; }
bad() { echo "FAIL $1${2:+ ($2)}"; fail=1; }
for f in genbatch systemctl; do
  printf '#!/usr/bin/env bash\necho "%s $*" >> "$FAKE_LOG"\n' "$f" > "$tmp/$f"
done
printf '#!/usr/bin/env bash\necho "gcloud $*" >> "$FAKE_LOG"\n[ "$1 $2" = "config get-value" ] && echo lab@example.invalid\nexit 0\n' > "$tmp/gcloud"
chmod +x "$tmp/genbatch" "$tmp/systemctl" "$tmp/gcloud"
run() { # run <case> [VAR=value...]: prints the exit code
  local d="$tmp/$1"; shift; mkdir -p "$d"; : > "$d/log"
  env FAKE_LOG="$d/log" AUTOGEN_DIR="$d" AUTOGEN_GCLOUD="$tmp/gcloud" AUTOGEN_GENBATCH="$tmp/genbatch" \
    AUTOGEN_SYSTEMCTL="$tmp/systemctl" AUTOGEN_SLEEP=0 AUTOGEN_MAX_PASSES=1 AUTOGEN_MIN_FREE_GB=0 "$@" \
    bash "$here/autogen.sh" > "$d/out" 2>&1
  echo $?
}

# past_cutoff_revokes: after the stop time no batch runs; the lab account is revoked and the unit disabled
rc=$(run cut AUTOGEN_NOW=2026-11-23T18:00:00Z)
l="$tmp/cut/log"
if [ "$rc" = 0 ] && ! grep -q '^genbatch' "$l" && grep -q 'gcloud auth revoke lab@example.invalid' "$l" \
   && grep -q 'systemctl --user disable hearthguard-autogen' "$l"; then ok past_cutoff_revokes; else bad past_cutoff_revokes "rc $rc: $(tr '\n' ';' < "$l")"; fi

# disk_floor_stops: no batch, no revoke
rc=$(run disk AUTOGEN_NOW=2026-11-22T00:00:00Z AUTOGEN_MIN_FREE_GB=1000000)
l="$tmp/disk/log"
if [ "$rc" = 0 ] && ! grep -q '^genbatch' "$l" && ! grep -q 'revoke' "$l" && grep -q 'disk floor' "$tmp/disk/out"; then ok disk_floor_stops; else bad disk_floor_stops "rc $rc"; fi

# before_cutoff_runs_round1_first: p53-still first, every batch once per pass, 3 workers, no revoke
rc=$(run go AUTOGEN_NOW=2026-11-22T00:00:00Z)
l="$tmp/go/log"
first=$(grep '^genbatch' "$l" | head -1)
if [ "$rc" = 0 ] && [ "$first" = "genbatch p53-still 3" ] && [ "$(grep -c '^genbatch' "$l")" = 6 ] && ! grep -q revoke "$l"; then
  ok before_cutoff_runs_round1_first; else bad before_cutoff_runs_round1_first "rc $rc: $(tr '\n' ';' < "$l")"; fi

# token_cmd_uses_quota_config: generate.py gets its tokens from the Pi's own gcloud login
if grep -q 'CLIPGEN_TOKEN_CMD=.*auth print-access-token --configuration hearthguard-quota' "$here/autogen.sh" 2>/dev/null; then
  ok token_cmd_uses_quota_config; else bad token_cmd_uses_quota_config; fi

exit $fail
