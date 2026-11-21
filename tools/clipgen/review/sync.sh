#!/usr/bin/env bash
# Pushes the label review page and the generated clips to the owner's LAN Pi, or pulls the verdicts back (P45).
#   REVIEW_HOST=<ip> REVIEW_USER=<user> REVIEW_KEY=~/.ssh/<key> bash tools/clipgen/review/sync.sh push|pull|status
# The host, user and key come only from the environment: the repo is public, so none of them is written here.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
clips="$here/../../harness/clips"
for v in REVIEW_HOST REVIEW_USER REVIEW_KEY; do
  if [ -z "${!v:-}" ]; then echo "set $v (see tools/clipgen/README.md, Review on the Pi)" >&2; exit 2; fi
done
SSH=(ssh -i "$REVIEW_KEY" -o IdentityAgent=none -o BatchMode=yes)
dest="$REVIEW_USER@$REVIEW_HOST"
remote='~/hearthguard-review'

case "${1:-}" in
  push)
    [ -s "$here/queue.json" ] || { echo "no queue.json: run bash tools/harness/clips/build-generated.sh first" >&2; exit 1; }
    "${SSH[@]}" "$dest" "mkdir -p $remote/clips/audio $remote/clips/visual ~/.config/systemd/user"
    rsync -a -e "${SSH[*]}" "$here/server.py" "$here/index.html" "$here/queue.json" "$dest:$remote/"
    rsync -a -e "${SSH[*]}" --include='gen-*' --exclude='*' "$clips/audio/" "$dest:$remote/clips/audio/"
    rsync -a -e "${SSH[*]}" --include='gen-*' --exclude='*' "$clips/visual/" "$dest:$remote/clips/visual/"
    rsync -a -e "${SSH[*]}" "$here/hearthguard-review.service" "$dest:.config/systemd/user/"
    "${SSH[@]}" "$dest" "systemctl --user daemon-reload && systemctl --user enable --now hearthguard-review >/dev/null 2>&1; systemctl --user restart hearthguard-review && systemctl --user is-active hearthguard-review"
    echo "review page: http://$REVIEW_HOST:8790/ ($(python3 -c 'import json,sys; print(len(json.load(open(sys.argv[1]))["clips"]))' "$here/queue.json") clips)"
    ;;
  pull)
    rsync -a -e "${SSH[*]}" "$dest:$remote/review.json" "$here/review.json" 2>/dev/null || { echo "no verdicts yet" >&2; exit 1; }
    python3 -c 'import json,sys,collections; r=json.load(open(sys.argv[1])); print(len(r), "verdicts:", dict(collections.Counter(v["verdict"] for v in r.values())))' "$here/review.json"
    ;;
  status)
    "${SSH[@]}" "$dest" "systemctl --user is-active hearthguard-review; systemctl --user is-enabled hearthguard-review"
    ;;
  *) echo "usage: sync.sh push|pull|status" >&2; exit 2 ;;
esac
