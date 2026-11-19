#!/usr/bin/env bash
# Loops a video file forever as a fake RTSP camera (H.264 + Opus) into go2rtc.
# Usage: publish.sh <video> [stream]   (stream defaults to fakecam_feed)
set -euo pipefail
VIDEO="${1:-}"
STREAM="${2:-fakecam_feed}"
if [[ -z "$VIDEO" || ! -f "$VIDEO" ]]; then
  echo "Usage: $0 <video file> [stream]  (file not found: '${VIDEO}')" >&2
  exit 1
fi
command -v ffmpeg >/dev/null || { echo "ffmpeg is not installed" >&2; exit 1; }
exec ffmpeg -hide_banner -loglevel warning -re -stream_loop -1 -i "$VIDEO" \
  -map 0:v:0 -map '0:a:0?' \
  -c:v libx264 -preset veryfast -tune zerolatency -pix_fmt yuv420p -g 30 \
  -c:a libopus -ar 48000 -ac 2 \
  -f rtsp -rtsp_transport tcp "rtsp://127.0.0.1:8554/$STREAM"
