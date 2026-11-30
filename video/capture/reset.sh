#!/usr/bin/env bash
# Resets the filming household between takes (P19): deletes the take's events (and their Storage
# snapshots/clips), its cameras (sources) and its custom rules. Members, invites and push devices stay.
#   HG_HID=<household id> bash video/capture/reset.sh
# The owner approved clearing this household's events for filming (2026-11-29).
set -euo pipefail
hid="${HG_HID:?set HG_HID to the filming household id}"
proj="${HG_PROJECT:-hearthguard-2026}"
fb() { npx -y firebase-tools@latest "$@" --project "$proj" 2>&1 | grep -v -i "deprecat\|trace-deprecation" || true; }
for c in events sources rules; do
  echo "deleting households/$hid/$c"
  fb firestore:delete "households/$hid/$c" -r --force
done
gcloud storage rm -r "gs://$proj.firebasestorage.app/households/$hid/events/" 2>/dev/null || echo "no Storage objects"
