#!/usr/bin/env bash
# P84, ON THE PI ONLY: copies the long demo clips to the owner's Google Drive as they arrive.
# Run by hearthguard-p84-watch.service, which hearthguard-p84-watch.path starts whenever a file lands in
# ~/hearthguard-p84/final or ~/hearthguard-p84/rejected (clips arrive there by an atomic move, never half-written).
# Uses rclone copy (adds, never deletes). staged/ and work/ are never uploaded.
#   env: DRIVE_REMOTE (default hearthguard-drive), DRIVE_FOLDER, RCLONE (tests), P84_ROOT (default ~/hearthguard-p84)
set -uo pipefail
remote="${DRIVE_REMOTE:-hearthguard-drive}"
folder="${DRIVE_FOLDER:-Hearthguard generated assets}"
root="${P84_ROOT:-$HOME/hearthguard-p84}"
RCLONE="${RCLONE:-rclone}"
rc=0
for d in final rejected; do
  [ -d "$root/$d" ] || continue
  "$RCLONE" copy "$root/$d" "$remote:$folder/raw/hearthguard-p84/$d" --exclude ".*" --log-level INFO || { echo "upload failed: $root/$d" >&2; rc=1; }
done
exit $rc
