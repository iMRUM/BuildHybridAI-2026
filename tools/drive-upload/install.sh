#!/usr/bin/env bash
# Installs, ON THE PI ONLY, a systemd user timer that pulls master and runs upload.sh every two hours.
#   install.sh            install and start      install.sh --remove   stop and uninstall
#   install.sh p84        P84: upload each long demo clip as it lands (works from a plain copy, no clone needed)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
units="$HOME/.config/systemd/user"
if [ "${1:-}" = "p84" ]; then
  # P84: upload each long demo clip as soon as it lands (hearthguard-p84-watch.path), not every two hours.
  mkdir -p "$units"
  cat > "$units/hearthguard-p84-watch.service" <<UNIT
[Unit]
Description=Upload new P84 demo clips to Google Drive
After=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/bin/env bash $here/p84-watch.sh
UNIT
  cat > "$units/hearthguard-p84-watch.path" <<UNIT
[Unit]
Description=Watch for new P84 demo clips

[Path]
PathChanged=%h/hearthguard-p84/final
PathChanged=%h/hearthguard-p84/rejected
MakeDirectory=yes
Unit=hearthguard-p84-watch.service

[Install]
WantedBy=default.target
UNIT
  systemctl --user daemon-reload
  systemctl --user enable --now hearthguard-p84-watch.path
  systemctl --user status hearthguard-p84-watch.path --no-pager | head -3
  exit 0
fi
main="$(cd "$here" && cd "$(git rev-parse --git-common-dir)/.." && pwd)"
if [ "${1:-}" = "--remove" ]; then
  systemctl --user disable --now hearthguard-drive-upload.timer 2>/dev/null || true
  rm -f "$units/hearthguard-drive-upload.service" "$units/hearthguard-drive-upload.timer"
  systemctl --user daemon-reload; echo "removed"; exit 0
fi
mkdir -p "$units"
cat > "$units/hearthguard-drive-upload.service" <<UNIT
[Unit]
Description=Upload Hearthguard generated assets to Google Drive
After=network-online.target

[Service]
Type=oneshot
Environment=DRIVE_PULL=1
Environment=DRIVE_RAW=1
ExecStart=/usr/bin/env bash $main/tools/drive-upload/upload.sh
UNIT
cat > "$units/hearthguard-drive-upload.timer" <<UNIT
[Unit]
Description=Upload Hearthguard generated assets to Google Drive every two hours

[Timer]
OnCalendar=*-*-* 00/2:17:00
Persistent=true
RandomizedDelaySec=120

[Install]
WantedBy=timers.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now hearthguard-drive-upload.timer
systemctl --user list-timers hearthguard-drive-upload.timer --no-pager
