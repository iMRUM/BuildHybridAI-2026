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

# disk_floor_waits_then_revokes: no batch at the disk floor, but the loop stays up and still revokes at the cutoff
d="$tmp/disk"; mkdir -p "$d"; echo 2026-11-22T00:00:00Z > "$d/now"
printf '#!/usr/bin/env bash\necho "sleep $*" >> "$FAKE_LOG"; echo 2026-11-23T18:00:00Z > "%s/now"\n' "$d" > "$tmp/advance"; chmod +x "$tmp/advance"
rc=$(run disk AUTOGEN_NOW_FILE="$d/now" AUTOGEN_SLEEP_CMD="$tmp/advance" AUTOGEN_MIN_FREE_GB=1000000)
l="$tmp/disk/log"
if [ "$rc" = 0 ] && ! grep -q '^genbatch' "$l" && grep -q '^sleep' "$l" && grep -q 'gcloud auth revoke lab@example.invalid' "$l" \
   && grep -q 'disk floor' "$tmp/disk/out"; then ok disk_floor_waits_then_revokes; else bad disk_floor_waits_then_revokes "rc $rc: $(tr '\n' ';' < "$l")"; fi

# failed_revoke_exits_1: a failed revoke must not disable the unit, so systemd retries it
printf '#!/usr/bin/env bash\necho "gcloud $*" >> "$FAKE_LOG"\n[ "$1 $2" = "config get-value" ] && { echo lab@example.invalid; exit 0; }\n[ "$1 $2" = "auth revoke" ] && exit 1\nexit 0\n' > "$tmp/gcloudfail"; chmod +x "$tmp/gcloudfail"
rc=$(run rvf AUTOGEN_NOW=2026-11-23T18:00:00Z AUTOGEN_GCLOUD="$tmp/gcloudfail")
l="$tmp/rvf/log"
if [ "$rc" = 1 ] && grep -q 'auth revoke' "$l" && ! grep -q 'disable' "$l"; then ok failed_revoke_exits_1; else bad failed_revoke_exits_1 "rc $rc: $(tr '\n' ';' < "$l")"; fi

# before_cutoff_runs_round1_first: two lanes (stills; Veo audio+video), round 1 before round 2 in each,
# every batch once per pass, 3 workers, no revoke
rc=$(run go AUTOGEN_NOW=2026-11-22T00:00:00Z)
l="$tmp/go/log"
pos() { grep -n "^genbatch $1 3$" "$l" | head -1 | cut -d: -f1; }
if [ "$rc" = 0 ] && [ "$(grep -c '^genbatch' "$l")" = 9 ] && ! grep -q revoke "$l" \
   && [ "$(pos p53-still)" -lt "$(pos p53r2-still)" ] && [ "$(pos p53-audio)" -lt "$(pos p53-video)" ] \
   && [ "$(pos p53-video)" -lt "$(pos p53r2-audio)" ] && [ "$(pos p53r2-audio)" -lt "$(pos p53r2-video)" ] \
   && [ "$(pos p53r2-still)" -lt "$(pos p53r3-still)" ] && [ "$(pos p53r2-video)" -lt "$(pos p53r3-audio)" ] && [ "$(pos p53r3-audio)" -lt "$(pos p53r3-video)" ]; then
  ok before_cutoff_runs_round1_first; else bad before_cutoff_runs_round1_first "rc $rc: $(tr '\n' ';' < "$l")"; fi

# lanes_run_in_parallel: a slow still batch does not hold up the Veo lane
printf '#!/usr/bin/env bash\necho "start $1" >> "$FAKE_LOG"; [ "$1" = p53-still ] && sleep 2; echo "end $1" >> "$FAKE_LOG"\n' > "$tmp/slowgen"; chmod +x "$tmp/slowgen"
rc=$(run par AUTOGEN_NOW=2026-11-22T00:00:00Z AUTOGEN_GENBATCH="$tmp/slowgen")
l="$tmp/par/log"
s_end=$(grep -n '^end p53-still$' "$l" | cut -d: -f1); a_start=$(grep -n '^start p53-audio$' "$l" | cut -d: -f1)
if [ "$rc" = 0 ] && [ -n "$s_end" ] && [ -n "$a_start" ] && [ "$a_start" -lt "$s_end" ]; then ok lanes_run_in_parallel; else bad lanes_run_in_parallel "rc $rc: $(tr '\n' ';' < "$l")"; fi

# token_cmd_uses_quota_config: generate.py gets its tokens from the Pi's own gcloud login
if grep -q 'CLIPGEN_TOKEN_CMD=.*auth print-access-token --configuration hearthguard-quota' "$here/autogen.sh" 2>/dev/null; then
  ok token_cmd_uses_quota_config; else bad token_cmd_uses_quota_config; fi

exit $fail
