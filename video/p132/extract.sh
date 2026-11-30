#!/usr/bin/env bash
# P132: cut the P115/P131 takes into 1080p30 H.264 segments for the edit.
#   bash video/p132/extract.sh <takes dir>   (default: ../../video/takes from a worktree)
# → video/public/media/p132/seg/<name>.mp4 (silent unless marked "audio")
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
T="${1:-$here/../../../video/takes}"
out="$here/public/media/p132/seg"
mkdir -p "$out"
cut() { # name src start dur [audio]
  local a=(-an); [ "${5:-}" = audio ] && a=(-c:a aac -b:a 192k)
  ffmpeg -loglevel error -y -ss "$3" -i "$2" -t "$4" -vf "scale=1920:1080:flags=lanczos,fps=30" \
    -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p "${a[@]}" "$out/$1.mp4"
  echo "$1"
}
C=$T/P115/hub_raw.mkv; H=$T/P131/duck_hybrid/hub_raw.mkv; P=$T/P131/duck_hybrid/phone_raw.mkv
W=$T/P131/demo_cat_waves/hub_raw.mkv; B=$T/P131/demo_cat_bark/hub_raw.mkv
# Duck: cloud-only (P115) vs hybrid (P131), synced on join, typing, save, fire (fire = 4 s into *_d).
cut cloud_a "$C" 324 16 & cut hyb_a "$H" 0 16 & cut phone_a "$P" 0 16 &
cut cloud_b "$C" 393 14 & cut hyb_b "$H" 50 14 &
cut cloud_c "$C" 416 6  & cut hyb_c "$H" 88 6 &
cut cloud_d "$C" 428 22 & cut hyb_d "$H" 103 22 &
wait
# Cat (hosted Try the demo).
cut cat_a "$W" 2 6 & cut cat_b "$W" 24 5 & cut cat_c "$W" 46 7 & cut cat_bark "$B" 11 10 audio &
# Waves.
cut waves_a "$W" 41 12 & cut waves_b "$W" 110 10 & cut waves_c "$B" 19 8 &
wait
