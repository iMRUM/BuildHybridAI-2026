#!/usr/bin/env bash
# Runs tools/mediagen on the owner's LAN Pi so raw outputs stay off the laptop (P51).
#   export REVIEW_HOST=<ip> REVIEW_USER=<user> REVIEW_KEY=~/.ssh/<key>     (never committed: the repo is public)
#   pi.sh run [names...]   code + prompts + a fresh 1-hour token to the Pi, then generates there in the background
#                          (log: ~/hearthguard-media/gen.log)
#   pi.sh token            pushes a fresh 1-hour token (a long batch needs one every ~50 min)
#   pi.sh status           running generation and the log tail
#   pi.sh fetch            the Pi's outputs into tools/mediagen/.out/ here (for review and keep.py)
#   pi.sh critique <dir>   screenshots (*.png) + brief + Impeccable checklists to the Pi, then critique.py there (P43)
#   pi.sh critique-fetch   the Pi's critique.json into docs/design/p43/critique-<n>.json
# MEDIAGEN_PROMPTS=<file> picks another prompts file (P43: tools/mediagen/prompts-p43.json); it is sent along.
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
    prompts="${MEDIAGEN_PROMPTS:-$here/prompts.json}"
    rs "$here/generate.py" "$here/prompts.json" "$prompts" "$dest:$M/tools/mediagen/"
    push_token
    args=""; [ $# -gt 0 ] && args=$(printf ' %q' "$@")   # no names = all entries (never an empty '')
    penv="export MEDIAGEN_PROMPTS=tools/mediagen/$(basename "$prompts") &&"
    "${SSH[@]}" "$dest" "cd $M && $penv export CLIPGEN_TOKEN_CMD=\"cat \$HOME/$M/.token\" && { setsid nohup python3 tools/mediagen/generate.py$args > gen.log 2>&1 < /dev/null & } ; echo started on the Pi"
    ;;
  critique)
    shots="${2:?usage: pi.sh critique <dir of .png>}"
    refs="$repo/.claude/skills/impeccable/reference"
    "${SSH[@]}" "$dest" "mkdir -p $M/tools/clipgen $M/tools/mediagen $M/critique/refs && rm -rf $M/critique/shots && mkdir -p $M/critique/shots"
    rs "$repo/tools/clipgen/generate.py" "$dest:$M/tools/clipgen/"
    rs "$here/critique.py" "$dest:$M/tools/mediagen/"
    rs "$shots/" "$dest:$M/critique/shots/"
    rs "$repo/docs/design/brief.md" "$dest:$M/critique/"
    rs "$refs/critique.md" "$refs/polish.md" "$dest:$M/critique/refs/" 2>/dev/null || echo "Impeccable refs missing: run ./scripts/install-design-skills.sh" >&2
    push_token
    "${SSH[@]}" "$dest" "cd $M && export CLIPGEN_TOKEN_CMD=\"cat \$HOME/$M/.token\" && rm -f critique/critique.json && { setsid nohup python3 tools/mediagen/critique.py --shots critique/shots --out critique/critique.json --brief critique/brief.md --refs critique/refs/critique.md critique/refs/polish.md > critique.log 2>&1 < /dev/null & } ; echo critique started on the Pi"
    ;;
  critique-fetch)
    d="$repo/docs/design/p43"; mkdir -p "$d"
    n=1; while [ -e "$d/critique-$n.json" ]; do n=$((n + 1)); done
    rs "$dest:$M/critique/critique.json" "$d/critique-$n.json"
    echo "fetched $d/critique-$n.json"
    ;;
  token) push_token; echo "token refreshed" ;;
  status)
    "${SSH[@]}" "$dest" "pgrep -af 'mediagen/(generate|critique).py' | head -3 || echo 'not running'; ls $M/tools/mediagen/.out | wc -l; tail -n 5 $M/gen.log 2>/dev/null; tail -n 3 $M/critique.log 2>/dev/null"
    ;;
  fetch)
    mkdir -p "$here/.out"
    rs "$dest:$M/tools/mediagen/.out/" "$here/.out/"
    echo "fetched: $(ls "$here/.out" | wc -l) files in $here/.out"
    ;;
  *) echo "usage: pi.sh run|token|status|fetch|critique <dir>|critique-fetch" >&2; exit 2 ;;
esac
