#!/usr/bin/env bash
# Loops a video file as a live HLS stream on this laptop, for testing Stream URL sources (P71).
#   serve-hls.sh <video> [--no-cors] [--port N]
# With CORS (the default) the hub plays it directly; with --no-cors the hub falls back to go2rtc.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CORS=1
PORT=8088
VIDEO=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --no-cors) CORS=0 ;;
    --port) PORT="$2"; shift ;;
    *) VIDEO="$1" ;;
  esac
  shift
done
if [[ -z "$VIDEO" || ! -f "$VIDEO" ]]; then
  echo "Usage: $0 <video file> [--no-cors] [--port N]  (file not found: '${VIDEO}')" >&2
  exit 1
fi
command -v ffmpeg >/dev/null || { echo "ffmpeg is not installed" >&2; exit 1; }
OUT="$(mktemp -d)"
trap 'kill $(jobs -p) 2>/dev/null || true; rm -rf "$OUT"' EXIT
ffmpeg -hide_banner -loglevel warning -re -stream_loop -1 -i "$VIDEO" -map 0:v:0 -map '0:a:0?' \
  -c:v libx264 -preset veryfast -tune zerolatency -pix_fmt yuv420p -g 30 -c:a aac -ar 44100 -ac 2 \
  -f hls -hls_time 2 -hls_list_size 6 -hls_flags delete_segments "$OUT/live.m3u8" &
SERVER=(python3 -I "$DIR/hls_server.py" "$OUT" "$PORT")
if [[ "$CORS" == 0 ]]; then SERVER+=(--no-cors); MODE="no CORS: the hub goes through go2rtc"; else MODE="CORS on: the hub plays it directly"; fi
echo "Paste in the hub: http://127.0.0.1:$PORT/live.m3u8  ($MODE)"
"${SERVER[@]}"
