#!/usr/bin/env bash
# Builds the P19 demo video from one take:
#   bash video/render.sh take-03
# → video/out/hearthguard-demo.mp4 (1080p30, about −14 LUFS) and video/out/hearthguard-demo.srt
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
take="${1:?take name, e.g. take-03}"
cd "$here"
npx tsx capture/derive.ts "$take"
npx tsx src/prepare.ts "$take"
npx remotion render Demo out/raw.mp4 --codec h264 --crf 18 --concurrency 4
ffmpeg -loglevel error -y -i out/raw.mp4 -c:v copy -af loudnorm=I=-14:TP=-1.5:LRA=11 -c:a aac -b:a 192k out/hearthguard-demo.mp4
ffprobe -v error -show_entries format=duration:stream=width,height,r_frame_rate,codec_type -of compact out/hearthguard-demo.mp4
