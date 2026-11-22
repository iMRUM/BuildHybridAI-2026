#!/usr/bin/env bash
# Copies assets/generated/ from the main checkout to the owner's Google Drive (never deletes anything there).
#   upload.sh [--dry-run]       env: DRIVE_REMOTE (default hearthguard-drive), DRIVE_FOLDER, RCLONE and GIT (tests)
#   DRIVE_PULL=1 (set by install.sh on the Pi): pull master into the Pi's clone first.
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
[ -d "$src" ] || { echo "nothing to upload: $src is missing" >&2; exit 0; }
exec "$RCLONE" copy "$src" "$remote:$folder" --exclude ".*" --log-level INFO "$@"
