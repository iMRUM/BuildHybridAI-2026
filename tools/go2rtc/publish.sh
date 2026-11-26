#!/usr/bin/env bash
# Loops a video file forever as a fake camera into go2rtc.
#   publish.sh <video> [stream]          RTSP (H.264 + Opus) to rtsp://127.0.0.1:8554/<stream>, default fakecam_feed
#   publish.sh <video> [stream] --rtmp   RTMP (H.264 + AAC) to rtmp://127.0.0.1:1935/<stream>, default rtmpcam
set -euo pipefail
RTMP=0
ARGS=()
for a in "$@"; do
  if [[ "$a" == "--rtmp" ]]; then RTMP=1; else ARGS+=("$a"); fi
done
VIDEO="${ARGS[0]:-}"
if [[ -z "$VIDEO" || ! -f "$VIDEO" ]]; then
  echo "Usage: $0 <video file> [stream] [--rtmp]  (file not found: '${VIDEO}')" >&2
  exit 1
fi
command -v ffmpeg >/dev/null || { echo "ffmpeg is not installed" >&2; exit 1; }
IN=(-hide_banner -loglevel warning -re -stream_loop -1 -i "$VIDEO" -map 0:v:0 -map '0:a:0?'
  -c:v libx264 -preset veryfast -tune zerolatency -pix_fmt yuv420p -g 30)
if [[ "$RTMP" == 1 ]]; then
  STREAM="${ARGS[1]:-rtmpcam}"
  echo "Paste in the hub: rtmp://127.0.0.1:1935/$STREAM"
  exec ffmpeg "${IN[@]}" -c:a aac -ar 44100 -ac 2 -f flv "rtmp://127.0.0.1:1935/$STREAM"
fi
STREAM="${ARGS[1]:-fakecam_feed}"
echo "Paste in the hub: rtsp://127.0.0.1:8554/$STREAM"
exec ffmpeg "${IN[@]}" -c:a libopus -ar 48000 -ac 2 -f rtsp -rtsp_transport tcp "rtsp://127.0.0.1:8554/$STREAM"
