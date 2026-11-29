#!/usr/bin/env bash
# Copies assets/generated/ from the main checkout to the owner's Google Drive (never deletes anything there).
#   upload.sh [--dry-run]       env: DRIVE_REMOTE (default hearthguard-drive), DRIVE_FOLDER, RCLONE and GIT (tests)
#   DRIVE_PULL=1 (set by install.sh on the Pi): pull master into the Pi's clone first.
#   DRIVE_RAW=1 (set by install.sh on the Pi): also upload every raw output in ~/hearthguard-*/tools/*/.out
#     and the P70 live clips in ~/hearthguard-live/clips.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
main="$(cd "$here" && cd "$(git rev-parse --git-common-dir)/.." && pwd)"   # the main checkout, even from a worktree
src="$main/assets/generated"
remote="${DRIVE_REMOTE:-hearthguard-drive}"
folder="${DRIVE_FOLDER:-Hearthguard generated assets}"
RCLONE="${RCLONE:-rclone}"
GIT="${GIT:-git}"
command -v "$RCLONE" >/dev/null || { echo "rclone is not installed (sudo apt install rclone)" >&2; exit 2; }
"$RCLONE" listremotes | grep -qx "$remote:" || { echo "no rclone remote '$remote' (see tools/drive-upload/README.md)" >&2; exit 2; }
if [ "${DRIVE_PULL:-}" = 1 ]; then
  "$GIT" -C "$main" pull --ff-only --quiet || echo "warning: git pull failed; uploading what is there" >&2
fi
rc=0
copy() { "$RCLONE" copy "$1" "$remote:$2" --exclude ".*" --log-level INFO "${opts[@]}" || { echo "upload failed: $1" >&2; rc=1; }; }
opts=("$@")
if [ -d "$src" ]; then copy "$src" "$folder"; else echo "nothing in $src" >&2; fi
# DRIVE_RAW=1 (set by install.sh on the Pi): every raw generation output on the Pi, reviewed or not,
# from any ~/hearthguard-*/tools/<tool>/.out, goes to <folder>/raw/<dir>/<tool>.
if [ "${DRIVE_RAW:-}" = 1 ]; then
  for out in "$HOME"/hearthguard-*/tools/*/.out; do
    [ -d "$out" ] || continue
    tool="$(basename "$(dirname "$out")")"; dir="$(basename "$(dirname "$(dirname "$(dirname "$out")")")")"
    copy "$out" "$folder/raw/$dir/$tool"
  done
  # P70 live clips (Pi-only evaluation, never published): cut clips and their label sidecars, no raw segments.
  live="$HOME/hearthguard-live/clips"
  if [ -d "$live" ]; then copy "$live" "$folder/raw/hearthguard-live/clips"; fi
  # P84 long demo clips (p84-watch.sh uploads them as they arrive; this is the backstop).
  for d in final rejected; do
    if [ -d "$HOME/hearthguard-p84/$d" ]; then copy "$HOME/hearthguard-p84/$d" "$folder/raw/hearthguard-p84/$d"; fi
  done
fi
exit $rc
