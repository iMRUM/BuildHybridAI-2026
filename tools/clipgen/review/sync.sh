#!/usr/bin/env bash
# Runs clip generation and the label review page on the owner's LAN Pi, and brings reviewed clips back (P45).
#   export REVIEW_HOST=<ip> REVIEW_USER=<user> REVIEW_KEY=~/.ssh/<key>     (never committed: the repo is public)
#   sync.sh push               page + server + systemd unit to the Pi; (re)starts the service
#   sync.sh gen <batch> [n]    code + prompts + a fresh 1-hour token to the Pi, then generates and builds the batch
#                              there in the background (raw outputs stay on the Pi); log: ~/hearthguard-gen/gen-<batch>.log
#   sync.sh token              pushes a fresh 1-hour access token (a long batch needs one every ~50 min)
#   sync.sh outbox <dir>       moves raw outputs made on this machine to the Pi's .out (then deletes them here)
#   sync.sh fetch              verdicts + queue back into review/, and the kept clips into tools/harness/clips/
#   sync.sh status             service state and running generation
#   sync.sh auto               P53: code, prompts and the autonomous loop to the Pi; enables hearthguard-autogen
#                              (needs the Pi's own gcloud login, see tools/clipgen/README.md "Autonomous Pi run")
#   sync.sh auto-status        the loop's unit state, free disk and the last 20 lines of its log
#   sync.sh flags <file>       P53: a flags.json (disagreements) to the review page; rebuilds the queue there
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../../.." && pwd)"
for v in REVIEW_HOST REVIEW_USER REVIEW_KEY; do
  if [ -z "${!v:-}" ]; then echo "set $v (see tools/clipgen/README.md, Review on the Pi)" >&2; exit 2; fi
done
SSH=(ssh -i "$REVIEW_KEY" -o IdentityAgent=none -o BatchMode=yes)
dest="$REVIEW_USER@$REVIEW_HOST"
R='hearthguard-review'   # page, server, review copies (clips/), queue.json, review.json
G='hearthguard-gen'      # mirror of the repo paths generation needs, and the raw outputs (.out)
rs() { rsync -a -e "${SSH[*]}" "$@"; }
TOKEN_CMD="${CLIPGEN_TOKEN_CMD:-gcloud auth print-access-token --configuration hearthguard-quota}"

push_token() {
  local t; t="$($TOKEN_CMD 2>/dev/null)" || true
  [ -n "$t" ] || { echo "no access token (gcloud auth login --configuration hearthguard-quota)" >&2; exit 1; }
  printf '%s' "$t" | "${SSH[@]}" "$dest" "mkdir -p $G && umask 077 && cat > $G/.token"
}

case "${1:-}" in
  push)
    "${SSH[@]}" "$dest" "mkdir -p $R/clips/audio $R/clips/visual .config/systemd/user"
    rs "$here/server.py" "$here/index.html" "$dest:$R/"
    rs "$here/hearthguard-review.service" "$dest:.config/systemd/user/"
    "${SSH[@]}" "$dest" "systemctl --user daemon-reload && systemctl --user enable --now hearthguard-review >/dev/null 2>&1; systemctl --user restart hearthguard-review && systemctl --user is-active hearthguard-review"
    echo "review page: http://$REVIEW_HOST:8790/"
    ;;
  gen)
    batch="${2:?usage: sync.sh gen <batch> [workers]}"; n="${3:-3}"
    "${SSH[@]}" "$dest" "mkdir -p $G/tools/clipgen/.out $G/tools/harness/clips/audio"
    rs "$repo/tools/clipgen/generate.py" "$repo/tools/clipgen/build_generated.py" "$repo/tools/clipgen/genbatch.sh" \
       "$repo/tools/clipgen/prompts.json" "$dest:$G/tools/clipgen/"
    # Sources of "fromFile" derived entries (CC clips already in the repo).
    files=$(python3 -c 'import json,sys; print("\n".join(sorted({c["derive"]["fromFile"] for c in json.load(open(sys.argv[1]))["clips"] if "fromFile" in c.get("derive", {})})))' "$repo/tools/clipgen/prompts.json")
    [ -n "$files" ] && (cd "$repo" && echo "$files" | rsync -a -e "${SSH[*]}" --files-from=- . "$dest:$G/")
    push_token
    "${SSH[@]}" "$dest" "cd $G && export CLIPGEN_TOKEN_CMD=\"cat \$HOME/$G/.token\" BUILD_CLIPS=\$HOME/$R/clips REVIEW_DIR=\$HOME/$R && { setsid nohup bash tools/clipgen/genbatch.sh $batch $n > gen-$batch.log 2>&1 < /dev/null & } ; echo started $batch on the Pi"
    ;;
  token) push_token; echo "token refreshed" ;;
  outbox)
    src="${2:?usage: sync.sh outbox <local .out dir>}"
    "${SSH[@]}" "$dest" "mkdir -p $G/tools/clipgen/.out"
    rs --remove-source-files "$src/" "$dest:$G/tools/clipgen/.out/"
    echo "moved $(ls -A "$src" | wc -l) left in $src"
    ;;
  fetch)
    rs "$dest:$R/queue.json" "$here/queue.json"
    rs "$dest:$R/review.json" "$here/review.json" 2>/dev/null || echo "no verdicts yet" >&2
    # The clips apply_review.py would admit: P45 Keeps, and P53 clips not marked Wrong/Unusable (P53 trusts unreviewed).
    kept=$(python3 "$repo/tools/clipgen/apply_review.py" --files)
    [ -n "$kept" ] && echo "$kept" | rsync -a -e "${SSH[*]}" --files-from=- "$dest:$R/clips/" "$repo/tools/harness/clips/"
    [ -s "$here/review.json" ] && python3 -c 'import json,sys,collections; r=json.load(open(sys.argv[1])); print(len(r), "verdicts:", dict(collections.Counter(v["verdict"] for v in r.values())))' "$here/review.json"
    echo "admitted clips fetched: $(echo -n "$kept" | grep -c . || true)"
    ;;
  status)
    "${SSH[@]}" "$dest" "systemctl --user is-active hearthguard-review; pgrep -af 'generate.py' | sed 's/ .*generate.py/ generate.py/' | head; tail -n 3 $G/gen-*.log 2>/dev/null"
    ;;
  auto)
    "${SSH[@]}" "$dest" "mkdir -p $G/tools/clipgen/.out $G/tools/clipgen/pi $G/tools/harness/clips/audio .config/systemd/user"
    rs "$repo/tools/clipgen/generate.py" "$repo/tools/clipgen/build_generated.py" "$repo/tools/clipgen/genbatch.sh" \
       "$repo/tools/clipgen/prompts.json" "$dest:$G/tools/clipgen/"
    rs "$repo/tools/clipgen/pi/autogen.sh" "$dest:$G/tools/clipgen/pi/"
    rs "$repo/tools/clipgen/pi/hearthguard-autogen.service" "$dest:.config/systemd/user/"
    "${SSH[@]}" "$dest" 'PATH=$HOME/google-cloud-sdk/bin:$PATH gcloud auth print-access-token --configuration hearthguard-quota >/dev/null' \
      || { echo "the Pi has no working gcloud login for hearthguard-quota (README: Autonomous Pi run)" >&2; exit 1; }
    # Without lingering, the user's systemd stops at logout and the loop never reaches its cutoff revoke.
    "${SSH[@]}" "$dest" 'loginctl show-user "$USER" -p Linger | grep -q "=yes"' \
      || { echo "lingering is off on the Pi: run 'sudo loginctl enable-linger \$USER' there first" >&2; exit 1; }
    "${SSH[@]}" "$dest" "systemctl --user daemon-reload && systemctl --user enable hearthguard-autogen >/dev/null 2>&1; systemctl --user restart hearthguard-autogen && systemctl --user is-active hearthguard-autogen"
    ;;
  auto-status)
    "${SSH[@]}" "$dest" "systemctl --user is-active hearthguard-autogen; systemctl --user is-enabled hearthguard-autogen; df -h \$HOME | tail -1; tail -n 20 $G/autogen.log 2>/dev/null"
    ;;
  flags)
    src="${2:?usage: sync.sh flags <flags.json>}"
    rs "$src" "$dest:$R/flags.json"
    "${SSH[@]}" "$dest" "cd $G && BUILD_CLIPS=\$HOME/$R/clips REVIEW_DIR=\$HOME/$R python3 tools/clipgen/build_generated.py --only __queue_only__ | tail -1"
    ;;
  *) echo "usage: sync.sh push|gen|token|outbox|fetch|status|auto|auto-status|flags" >&2; exit 2 ;;
esac
