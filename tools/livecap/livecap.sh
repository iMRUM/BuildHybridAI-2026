#!/usr/bin/env bash
# P70: live outdoor footage on the owner's Pi (record, cut, label on the quota), and the scored set back here.
#   export REVIEW_HOST=<ip> REVIEW_USER=<user> REVIEW_KEY=~/.ssh/<key>     (never committed: the repo goes public)
#   livecap.sh push            code, streams, rules, units and review page to ~/hearthguard-live; (re)starts the units
#   livecap.sh status          units, streams recording, clips and labels per rule, free disk, last log lines
#   livecap.sh fetch           sidecars + verdicts from the Pi, then the selected clips into tools/harness/liveclips/
#   livecap.sh flags <file>    a flags.json (disagreements after a harness run) to the live review page
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
for v in REVIEW_HOST REVIEW_USER REVIEW_KEY; do
  if [ -z "${!v:-}" ]; then echo "set $v (see tools/livecap/README.md)" >&2; exit 2; fi
done
SSH=(ssh -i "$REVIEW_KEY" -o IdentityAgent=none -o BatchMode=yes)
dest="$REVIEW_USER@$REVIEW_HOST"
L='hearthguard-live'
rs() { rsync -a -e "${SSH[*]}" "$@"; }
UNITS="${LIVECAP_UNITS:-hearthguard-live-rec hearthguard-live-cut hearthguard-live-label hearthguard-live-review hearthguard-live-archive hearthguard-live-stills}"

case "${1:-}" in
  push)
    "${SSH[@]}" "$dest" "mkdir -p $L/app/livecap $L/app/review $L/review .config/systemd/user"
    rs --delete "$here/livecap/" "$dest:$L/app/livecap/"
    rs "$here/streams.json" "$repo/tools/harness/liveclips/custom-rules.json" "$dest:$L/app/"
    rs "$repo/tools/clipgen/review/server.py" "$dest:$L/app/review/"
    rs "$here/review/index.html" "$dest:$L/review/"
    rs "$here"/pi/*.service "$dest:.config/systemd/user/"
    "${SSH[@]}" "$dest" "systemctl --user daemon-reload; for u in $UNITS; do [ -f .config/systemd/user/\$u.service ] && { systemctl --user enable \$u >/dev/null 2>&1; systemctl --user restart \$u; echo \$u \$(systemctl --user is-active \$u); }; done"
    ;;
  status)
    "${SSH[@]}" "$dest" "for u in $UNITS; do echo \$u \$(systemctl --user is-active \$u 2>/dev/null); done; df -h \$HOME | tail -1
      echo recording: \$(find $L/raw -name '*.mkv' -mmin -6 2>/dev/null | xargs -r -n1 dirname | sort -u | wc -l) streams wrote in the last 6 min
      (cd $L/app && python3 -m livecap.stats) || true
      for f in rec cut label archive stills; do echo \"--- \$f\"; tail -n 4 $L/\$f.log 2>/dev/null; done"
    ;;
  fetch)
    mkdir -p "$here/.fetch"
    rs --include='*.json' --exclude='*' "$dest:$L/clips/" "$here/.fetch/sidecars/"
    rs "$dest:$L/review/review.json" "$here/.fetch/review.json" 2>/dev/null || echo '{}' > "$here/.fetch/review.json"
    (cd "$here" && python3 -m livecap.fetch --plan "$here/.fetch") > "$here/.fetch/files.txt"
    [ -s "$here/.fetch/files.txt" ] && rs --files-from="$here/.fetch/files.txt" "$dest:$L/clips/" "$here/.fetch/media/"
    (cd "$here" && python3 -m livecap.fetch --write "$here/.fetch" "$repo/tools/harness/liveclips")
    ;;
  flags)
    src="${2:?usage: livecap.sh flags <flags.json>}"
    rs "$src" "$dest:$L/review/flags.json"
    "${SSH[@]}" "$dest" "cd $L/app && python3 -m livecap.label --queue-only"
    ;;
  *) echo "usage: livecap.sh push|status|fetch|flags" >&2; exit 2 ;;
esac
