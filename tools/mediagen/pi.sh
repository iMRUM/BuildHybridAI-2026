#!/usr/bin/env bash
# Runs tools/mediagen on the owner's LAN Pi so raw outputs stay off the laptop (P51).
#   export REVIEW_HOST=<ip> REVIEW_USER=<user> REVIEW_KEY=~/.ssh/<key>     (never committed: the repo is public)
#   pi.sh run [names...]   code + prompts + a fresh 1-hour token to the Pi, then generates there in the background
#                          (log: ~/hearthguard-media/gen.log)
#   pi.sh token            pushes a fresh 1-hour token (a long batch needs one every ~50 min)
#   pi.sh status           running generation and the log tail
#   pi.sh fetch            the Pi's outputs into tools/mediagen/.out/ here (for review and keep.py)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
for v in REVIEW_HOST REVIEW_USER REVIEW_KEY; do
  if [ -z "${!v:-}" ]; then echo "set $v (see tools/mediagen/README.md)" >&2; exit 2; fi
done
SSH=(ssh -i "$REVIEW_KEY" -o IdentityAgent=none -o BatchMode=yes)
dest="$REVIEW_USER@$REVIEW_HOST"
M='hearthguard-media'
rs() { rsync -a -e "${SSH[*]}" "$@"; }
TOKEN_CMD="${CLIPGEN_TOKEN_CMD:-gcloud auth print-access-token --configuration hearthguard-quota}"

push_token() {
  local t; t="$($TOKEN_CMD 2>/dev/null)" || true
  [ -n "$t" ] || { echo "no access token (gcloud auth login --configuration hearthguard-quota)" >&2; exit 1; }
  printf '%s' "$t" | "${SSH[@]}" "$dest" "mkdir -p $M && umask 077 && cat > $M/.token"
}

case "${1:-}" in
  run)
    shift
    "${SSH[@]}" "$dest" "mkdir -p $M/tools/clipgen $M/tools/mediagen/.out"
    rs "$repo/tools/clipgen/generate.py" "$dest:$M/tools/clipgen/"
    rs "$here/generate.py" "$here/prompts.json" "$dest:$M/tools/mediagen/"
    push_token
    args=""; [ $# -gt 0 ] && args=$(printf ' %q' "$@")   # no names = all entries (never an empty '')
    "${SSH[@]}" "$dest" "cd $M && export CLIPGEN_TOKEN_CMD=\"cat \$HOME/$M/.token\" && { setsid nohup python3 tools/mediagen/generate.py$args > gen.log 2>&1 < /dev/null & } ; echo started on the Pi"
    ;;
  token) push_token; echo "token refreshed" ;;
  status)
    "${SSH[@]}" "$dest" "pgrep -af 'mediagen/generate.py' | head -3 || echo 'not running'; ls $M/tools/mediagen/.out | wc -l; tail -n 5 $M/gen.log 2>/dev/null"
    ;;
  fetch)
    mkdir -p "$here/.out"
    rs "$dest:$M/tools/mediagen/.out/" "$here/.out/"
    echo "fetched: $(ls "$here/.out" | wc -l) files in $here/.out"
    ;;
  *) echo "usage: pi.sh run|token|status|fetch" >&2; exit 2 ;;
esac
