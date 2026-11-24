#!/usr/bin/env bash
# Downloads a pinned go2rtc (once, checksum-verified) and runs it with this folder's config,
# behind guard.py on 127.0.0.1:1984, which admits only the hub's own web origins (P73).
set -euo pipefail
GO2RTC_VERSION="1.9.15"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN="$DIR/bin/go2rtc-$GO2RTC_VERSION"

# sha256 of each v1.9.15 release asset. The release publishes no digests; recorded 2026-11-23.
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64) ASSET="go2rtc_linux_amd64"; SHA="20b46c6910734cb05ecefb234066f36868ff19b42ba1418a7a32e13a3e035712" ;;
  Linux-aarch64 | Linux-arm64) ASSET="go2rtc_linux_arm64"; SHA="af416f22b21a24ab83b8d78642190b4932ae695b4e386853f11d1b0319781763" ;;
  Darwin-arm64) ASSET="go2rtc_mac_arm64.zip"; SHA="d0cf858a71803dce2377423bc830639137ee96c335f88e9912e7f7898374266d" ;;
  Darwin-x86_64) ASSET="go2rtc_mac_amd64.zip"; SHA="7ca6075421b824eebe0383d20bd42a6f6a7ec7591a60931d42290f1d375169b9" ;;
  *) echo "Unsupported platform $(uname -s)-$(uname -m). See README.md for Windows." >&2; exit 1 ;;
esac

sha256_of() {
  if command -v sha256sum >/dev/null; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

if [[ ! -x "$BIN" ]]; then
  mkdir -p "$DIR/bin"
  if [[ "$ASSET" == *.zip ]] && ! command -v unzip >/dev/null; then
    echo "unzip is not installed" >&2
    exit 1
  fi
  URL="https://github.com/AlexxIT/go2rtc/releases/download/v$GO2RTC_VERSION/$ASSET"
  TMP="$DIR/bin/$ASSET.part"
  echo "Downloading go2rtc $GO2RTC_VERSION ($ASSET)…"
  curl -fsSL "$URL" -o "$TMP"
  if [[ "$(sha256_of "$TMP")" != "$SHA" ]]; then
    rm -f "$TMP"
    echo "checksum mismatch for $ASSET" >&2
    exit 1
  fi
  if [[ "$ASSET" == *.zip ]]; then
    unzip -o -q "$TMP" -d "$DIR/bin"
    mv "$DIR/bin/go2rtc" "$BIN"
    rm "$TMP"
  else
    mv "$TMP" "$BIN"
  fi
  chmod +x "$BIN"
fi

ARGS=(-config "$DIR/go2rtc.yaml")
if [[ -f "$DIR/go2rtc.local.yaml" ]]; then ARGS+=(-config "$DIR/go2rtc.local.yaml"); fi
command -v python3 >/dev/null || { echo "python3 is not installed (needed for guard.py)" >&2; exit 1; }
"$BIN" "${ARGS[@]}" &
GO2RTC_PID=$!
python3 -I "$DIR/guard.py" &
GUARD_PID=$!
trap 'kill "$GO2RTC_PID" "$GUARD_PID" 2>/dev/null; wait 2>/dev/null || true' EXIT INT TERM
# Stop both when either one exits.
set +e
# Portable to macOS's bash 3.2 (no `wait -n`): poll until either process is gone.
while kill -0 "$GO2RTC_PID" 2>/dev/null && kill -0 "$GUARD_PID" 2>/dev/null; do sleep 1; done
if kill -0 "$GO2RTC_PID" 2>/dev/null; then wait "$GUARD_PID"; else wait "$GO2RTC_PID"; fi
STATUS=$?
exit "$STATUS"
