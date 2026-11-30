#!/usr/bin/env bash
# P132: 15 Devpost gallery images (3:2, 1920x1280 JPG, < 5 MB) from the final demo video.
#   bash video/p132/gallery.sh <demo.mp4> <out dir>
set -euo pipefail
in="${1:?demo mp4}"; out="${2:?out dir}"; mkdir -p "$out"
F=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf
n=0
shot() { src "$in" "$@"; }
src() { # file time caption
  n=$((n + 1)); local f; f=$(printf "%s/%02d.jpg" "$out" "$n")
  local cap="${3//:/\\:}"
  ffmpeg -loglevel error -y -ss "$2" -i "$1" -frames:v 1 \
    -vf "pad=1920:1280:0:0:color=0x1b1510,drawtext=fontfile=$F:text='$cap':fontcolor=0xf3e7d3:fontsize=46:x=(w-text_w)/2:y=1080+(200-text_h)/2" \
    -q:v 3 "$f"
  echo "$f $(du -k "$f" | cut -f1) KB"
}
shot 4    "Hearthguard: a private AI camera from the phones you already own"
shot 14   "A spare Android phone joins as a camera in seconds"
shot 22   "Cloud only vs hybrid, side by side, same rule and same clip"
src "$(dirname "$0")/../public/media/p132/seg"/hyb_b.mp4 9 "Describe a rule in plain English; Gemini drafts it on the laptop"
src "$(dirname "$0")/../public/media/p132/seg"/hyb_c.mp4 4 "Rule saved: on this laptop first, the cloud confirms"
src "$(dirname "$0")/../public/media/p132/seg"/hyb_d.mp4 4.5 "Hybrid: Gemini Nano matches on-device, one frame goes to the cloud"
shot 60   "Both modes fire; hybrid sends far less of your space away"
shot 70   "Try the demo: no login, every rule fires from bundled clips"
shot 84   "Cat on the counter: decided on the laptop, 0 frames left the device"
shot 89   "The bark plays on the device that saw it"
shot 100  "One rule, two beaches"
shot 106  "Dangerous waves: Nano on-device, then Cloud confirmed"
shot 118  "Calm waves stay quiet under the very same rule"
shot 126  "Every decision shows where it ran and how many frames left"
shot 133  "Built with Firebase AI Logic: on-device first, cloud when it matters"
