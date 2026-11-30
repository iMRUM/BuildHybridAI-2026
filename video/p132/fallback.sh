#!/usr/bin/env bash
# P132 safety-net cut, ffmpeg only (no Remotion). Needs extract.sh's segments and the vo-*.wav narration.
#   bash video/p132/fallback.sh
# → video/out/fallback/hearthguard-demo-fallback.mp4 and contact.png
set -euo pipefail
V="$(cd "$(dirname "$0")/.." && pwd)"
S=$V/public/media/p132/seg; N=$V/public/media/p132/vo
MUSIC=$V/../assets/generated/P51/music-calm-a.mp3
O=$V/out/fallback; W=$O/work; mkdir -p "$W"
F=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf; FB=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf
BG=0x1b1510; FG=0xf3e7d3; MU=0xb8a690; AC=0xf2a54a
ENC=(-c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -r 30 -an)
t() { printf '%s' "$2" > "$W/$1.txt"; }   # texts go through files: no filter escaping
dt() { # file size color y font [x]
  echo "drawtext=fontfile=$4:textfile=$W/$1.txt:fontsize=$2:fontcolor=$3:x=${6:-(w-text_w)/2}:y=$5"
}
label() { # name: label box at top-left over full-frame footage
  echo "drawtext=fontfile=$FB:textfile=$W/$1.txt:fontsize=34:fontcolor=white:box=1:boxcolor=0x0e0a07@0.82:boxborderw=16:x=40:y=36"
}

t title "Hearthguard"; t sub "A private AI camera from the phones you already own"
t left "Cloud only (no Nano) · every check to the cloud"
t right "Hybrid · Nano on the laptop first · 1 frame to confirm"
t cat "Decided on this laptop · 0 frames left the device"
t waves "Same rule, two cameras · dangerous alerts, calm stays quiet"
t e1 "Try the demo, no login"; t e2 "hearthguard-2026.web.app"
t e3 "Built with Firebase AI Logic · Gemini Nano on device, Gemini in the cloud"

# 1. Title, 17 s
ffmpeg -loglevel error -y -f lavfi -i "color=c=$BG:s=1920x1080:r=30:d=17" \
  -vf "$(dt title 120 $FG $FB 400),$(dt sub 44 $MU $F 570),fade=in:0:15,fade=out:st=16.4:d=0.6" "${ENC[@]}" "$W/1.mp4"

# 2. Duck, side by side, 58 s
i=0
for x in a b c d; do
  ffmpeg -loglevel error -y -i "$S/cloud_$x.mp4" -i "$S/hyb_$x.mp4" -filter_complex \
    "[0:v]scale=956:538[l];[1:v]scale=956:538[r];[l]pad=960:540:2:1:color=$BG[l2];[r]pad=960:540:2:1:color=$BG[r2];\
[l2][r2]hstack,pad=1920:1080:0:300:color=$BG,$(dt left 28 $FG $FB 250 '(960-text_w)/2'),$(dt right 28 $AC $FB 250 '960+(960-text_w)/2')" \
    "${ENC[@]}" "$W/2$x.mp4"
done

# 3. Cat 28 s and 4. Waves 30 s (full frame + label)
for x in cat_a cat_b cat_c cat_bark; do ffmpeg -loglevel error -y -i "$S/$x.mp4" -vf "$(label cat)" "${ENC[@]}" "$W/3$x.mp4"; done
for x in waves_a waves_b waves_c; do ffmpeg -loglevel error -y -i "$S/$x.mp4" -vf "$(label waves)" "${ENC[@]}" "$W/4$x.mp4"; done

# 5. End, 15 s
ffmpeg -loglevel error -y -f lavfi -i "color=c=$BG:s=1920x1080:r=30:d=15" \
  -vf "$(dt e1 92 $FG $FB 380),$(dt e2 52 $AC $FB 520),$(dt e3 34 $MU $F 640),fade=in:0:15,fade=out:st=13.5:d=1.5" "${ENC[@]}" "$W/5.mp4"

: > "$W/list.txt"
for f in 1 2a 2b 2c 2d 3cat_a 3cat_b 3cat_c 3cat_bark 4waves_a 4waves_b 4waves_c 5; do echo "file '$W/$f.mp4'" >> "$W/list.txt"; done
ffmpeg -loglevel error -y -f concat -safe 0 -i "$W/list.txt" -c copy "$W/video.mp4"
DUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$W/video.mp4")

# Audio: narration at section offsets, the bark's own sound, music bed ducked and faded.
# Sections: title 0, duck 17 (+16, +36), cat 75 (bark at 75+18=93), waves 103, end 133.
ffmpeg -loglevel error -y -i "$W/video.mp4" \
  -i "$N/vo-intro.wav" -i "$N/vo-duck1.wav" -i "$N/vo-duck2.wav" -i "$N/vo-duck3.wav" \
  -i "$N/vo-cat.wav" -i "$N/vo-waves.wav" -i "$N/vo-end.wav" -i "$S/cat_bark.mp4" \
  -stream_loop -1 -i "$MUSIC" -filter_complex \
  "[1:a]adelay=500:all=1[a1];[2:a]adelay=17500:all=1[a2];[3:a]adelay=33500:all=1[a3];[4:a]adelay=53000:all=1[a4];\
[5:a]adelay=75500:all=1[a5];[6:a]adelay=103500:all=1[a6];[7:a]adelay=133200:all=1[a7];\
[8:a]volume=0.8,adelay=93000:all=1[bk];\
[9:a]volume=-24dB,atrim=0:$DUR,afade=t=out:st=$(echo "$DUR-3" | bc):d=3[m];\
[a1][a2][a3][a4][a5][a6][a7][bk][m]amix=inputs=9:duration=longest:normalize=0,atrim=0:$DUR,loudnorm=I=-14:TP=-1.5:LRA=11[aout]" \
  -map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 192k -ar 48000 "$O/hearthguard-demo-fallback.mp4"

ffprobe -v error -show_entries format=duration:stream=codec_type,width,height,r_frame_rate -of compact "$O/hearthguard-demo-fallback.mp4"
ffmpeg -loglevel error -y -i "$O/hearthguard-demo-fallback.mp4" -vf "fps=1/6,scale=480:-1,tile=5x5" -frames:v 1 "$O/contact.png"
echo "done: $O/hearthguard-demo-fallback.mp4"
