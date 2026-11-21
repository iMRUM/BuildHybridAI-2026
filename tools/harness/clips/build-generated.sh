#!/usr/bin/env bash
# Builds the harness copies of the synthetic Veo clips (P33) from tools/clipgen/.out/.
#   python3 tools/clipgen/generate.py && bash tools/harness/clips/build-generated.sh
# Kept apart from build.sh so it runs without re-downloading the CC sources. Licences: LICENSES.md.
set -euo pipefail
cd "$(dirname "$0")"
SRC=../../clipgen/.out
mkdir -p visual
for n in fall fall-b fall-c fire-attended fire-attended-b; do
  if [[ ! -s "$SRC/$n.mp4" ]]; then echo "missing $SRC/$n.mp4 (run tools/clipgen/generate.py)" >&2; continue; fi
  ffmpeg -hide_banner -loglevel error -y -i "$SRC/$n.mp4" -an -t 8 \
    -vf "scale='min(640,iw)':-2,fps=15,format=yuv420p" \
    -c:v libx264 -preset slow -crf 28 -movflags +faststart "visual/gen-$n.mp4"
  echo "built visual/gen-$n.mp4"
done
