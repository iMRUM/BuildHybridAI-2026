#!/usr/bin/env bash
# Autonomous P53 generation on the owner's LAN Pi (systemd user unit hearthguard-autogen; the laptop may be off).
# Runs the P53 batches round 1 then round 2 with genbatch.sh, and repeats them (a rerun retries only what failed)
# until the stop time or the disk floor. Tokens come from the Pi's own gcloud login of the quota lab account
# (configuration hearthguard-quota), minted per request as 1-hour access tokens. At the stop time it revokes that
# account on the Pi and disables itself. generate.py enforces the same stop time and disk floor per request.
# Installed and started by: tools/clipgen/review/sync.sh auto
set -u
cd "${AUTOGEN_DIR:-$HOME/hearthguard-gen}" || exit 1
STOP_AT="${AUTOGEN_STOP_AT:-2026-11-23T23:59:00-08:00}"
MIN_GB="${AUTOGEN_MIN_FREE_GB:-5}"
GCLOUD="${AUTOGEN_GCLOUD:-gcloud}"
GENBATCH="${AUTOGEN_GENBATCH:-bash tools/clipgen/genbatch.sh}"
SYSTEMCTL="${AUTOGEN_SYSTEMCTL:-systemctl}"
STILL_BATCHES="${AUTOGEN_STILL_BATCHES:-p53-still p53r2-still p53r3-still}"
VEO_BATCHES="${AUTOGEN_VEO_BATCHES:-p53-audio p53-video p53r2-audio p53r2-video p53r3-audio p53r3-video}"
WORKERS="${AUTOGEN_WORKERS:-3}"
SLEEP="${AUTOGEN_SLEEP:-600}"
MAX_PASSES="${AUTOGEN_MAX_PASSES:-1000}"

export CLIPGEN_TOKEN_CMD="$GCLOUD auth print-access-token --configuration hearthguard-quota"
export CLIPGEN_STOP_AT="$STOP_AT" CLIPGEN_MIN_FREE_GB="$MIN_GB"
export BUILD_CLIPS="${BUILD_CLIPS:-$HOME/hearthguard-review/clips}" REVIEW_DIR="${REVIEW_DIR:-$HOME/hearthguard-review}"

log() { echo "$(date -u +%FT%TZ) autogen: $*"; }
now_s() {
  if [ -n "${AUTOGEN_NOW_FILE:-}" ]; then date -d "$(cat "$AUTOGEN_NOW_FILE")" +%s
  elif [ -n "${AUTOGEN_NOW:-}" ]; then date -d "$AUTOGEN_NOW" +%s
  else date +%s; fi
}
stop_s() { date -d "$STOP_AT" +%s; }
past_stop() { [ "$(now_s)" -ge "$(stop_s)" ]; }
disk_low() { [ "$(df -Pk . | awk 'NR==2 {print $4}')" -lt "$(awk -v g="$MIN_GB" 'BEGIN {printf "%d", g * 1000000}')" ]; }
SLEEP_CMD="${AUTOGEN_SLEEP_CMD:-sleep}"
nap() { # sleeps at most $1 seconds, and never past the stop time
  local left=$(( $(stop_s) - $(now_s) )); [ "$left" -lt 1 ] && left=1
  $SLEEP_CMD $(( $1 < left ? $1 : left ))
}

cutoff() {
  log "stop time $STOP_AT reached: revoking the quota account on this Pi and disabling the unit"
  acct="$($GCLOUD config get-value account --configuration hearthguard-quota 2>/dev/null)"
  if [ -n "$acct" ] && ! $GCLOUD auth revoke "$acct"; then
    log "revoke failed: exiting 1 so systemd retries it (Restart=on-failure)"
    exit 1
  fi
  $SYSTEMCTL --user disable hearthguard-autogen || true
  exit 0
}
check() {
  past_stop && cutoff
  if disk_low; then
    # Stay up: no more generation, but the credential must still be revoked at the stop time.
    log "disk floor reached (< $MIN_GB GB free): no more generation; waiting for $STOP_AT to revoke"
    until past_stop; do nap 600; done
    cutoff
  fi
}

# Stills (Gemini image) and Veo (audio + video) have separate rate limits, so they run as two parallel lanes.
lane() { # lane <batch>...: runs them in order, stopping early at the stop time or the disk floor
  for b in "$@"; do
    { past_stop || disk_low; } && return 0
    log "pass $pass: batch $b"
    $GENBATCH "$b" "$WORKERS"
  done
}

pass=0
while [ "$pass" -lt "$MAX_PASSES" ]; do
  pass=$((pass + 1))
  check
  lane $STILL_BATCHES &
  lane $VEO_BATCHES &
  wait
  check
  [ "$pass" -lt "$MAX_PASSES" ] && nap "$SLEEP"
done
log "finished $MAX_PASSES passes"
