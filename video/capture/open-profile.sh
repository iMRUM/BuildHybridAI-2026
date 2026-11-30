#!/usr/bin/env bash
# Opens plain Chrome (not automated, so Google sign-in is allowed) on a filming profile.
#   bash video/capture/open-profile.sh hub|main|backup [url]
# Profiles live in video/.profiles/<name> (gitignored). Close the window when done.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
name="${1:?profile name}"
url="${2:-https://hearthguard-2026.web.app/signin}"
exec google-chrome --user-data-dir="$here/.profiles/$name" --no-first-run --no-default-browser-check \
  --new-window "$url" >/dev/null 2>&1
