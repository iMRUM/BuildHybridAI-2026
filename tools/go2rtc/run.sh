#!/usr/bin/env bash
# Downloads a pinned go2rtc (once) and runs it with this folder's config.
set -euo pipefail
GO2RTC_VERSION="1.9.15"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN="$DIR/bin/go2rtc-$GO2RTC_VERSION"

case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) ASSET="go2rtc_linux_amd64" ;;
  Linux-aarch64 | Linux-arm64) ASSET="go2rtc_linux_arm64" ;;
  Darwin-arm64) ASSET="go2rtc_mac_arm64.zip" ;;
  Darwin-x86_64) ASSET="go2rtc_mac_amd64.zip" ;;
  *) echo "Unsupported platform $(uname -s)-$(uname -m). See README.md for Windows." >&2; exit 1 ;;
esac

if [[ ! -x "$BIN" ]]; then
  mkdir -p "$DIR/bin"
  URL="https://github.com/AlexxIT/go2rtc/releases/download/v$GO2RTC_VERSION/$ASSET"
  echo "Downloading go2rtc $GO2RTC_VERSION ($ASSET)…"
  if [[ "$ASSET" == *.zip ]]; then
    curl -fsSL "$URL" -o "$DIR/bin/go2rtc.zip"
    unzip -o -q "$DIR/bin/go2rtc.zip" -d "$DIR/bin"
    mv "$DIR/bin/go2rtc" "$BIN"
    rm "$DIR/bin/go2rtc.zip"
  else
    curl -fsSL "$URL" -o "$BIN"
  fi
  chmod +x "$BIN"
fi

ARGS=(-config "$DIR/go2rtc.yaml")
if [[ -f "$DIR/go2rtc.local.yaml" ]]; then ARGS+=(-config "$DIR/go2rtc.local.yaml"); fi
exec "$BIN" "${ARGS[@]}"
