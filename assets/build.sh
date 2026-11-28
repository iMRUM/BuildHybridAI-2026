#!/usr/bin/env bash
# Rebuilds the demo-media library from its sources.
#   bash assets/build.sh            build everything
#   bash assets/build.sh fall bark  build only the named outputs (basename, no extension)
# Third-party sources download into assets/.cache/ (gitignored). Owner-filmed
# originals are read from assets/.cache/owner/<name>.* and never committed.
# Every source's licence is recorded in assets/LICENSES.md; check with assets/check.sh.
set -euo pipefail
cd "$(dirname "$0")"
CACHE=.cache
mkdir -p "$CACHE" "$CACHE/owner" demo sounds

ONLY=("$@")
want() { # want <out-path>: true if building everything or the basename was named
  [[ ${#ONLY[@]} -eq 0 ]] && return 0
  local b; b=$(basename "${1%.*}")
  for n in "${ONLY[@]}"; do [[ "$n" == "$b" ]] && return 0; done
  return 1
}

FF=(ffmpeg -hide_banner -loglevel error -y)
MP3=(-ac 1 -ar 44100 -c:a libmp3lame -q:a 4)

fetch() { # fetch <url> <cache-name>: download once into the cache; echoes the path
  local url="$1" out="$CACHE/$2"
  if [[ ! -s "$out" ]]; then
    if [[ "$url" == *youtube.com* || "$url" == *youtu.be* ]]; then
      yt-dlp -q -f 'bv*[height<=1080][ext=mp4]/bv*[height<=1080]' -o "$out" "$url" >&2 \
        || { echo "download failed: $2 ($url)" >&2; exit 1; }
    else
      curl -fsSL -A 'hearthguard-assets/1.0' -o "$out" "$url" \
        || { rm -f "$out"; echo "download failed: $2 ($url)" >&2; exit 1; }
    fi
  fi
  echo "$out"
}

owner() { # owner <name>: echoes the owner's original, or nothing if not supplied yet
  local f; f=$(find "$CACHE/owner" -maxdepth 1 -type f -name "$1.*" | head -n1)
  [[ -n "$f" ]] || { echo "waiting for owner: $1 (put it in assets/$CACHE/owner/$1.<ext>)" >&2; return 1; }
  echo "$f"
}

video() { # video <src> <out> <start-s> <dur-s>: H.264, <=720p, no audio, faststart
  "${FF[@]}" -ss "$3" -t "$4" -i "$1" -an \
    -vf "scale=-2:'min(720,ih)':flags=lanczos,fps=30,format=yuv420p" \
    -c:v libx264 -preset slow -crf 26 -movflags +faststart "$2"
  echo "built $2"
}

audio() { # audio <src> <out> <start-s> <dur-s>: mono 44.1 kHz MP3
  "${FF[@]}" -ss "$3" -t "$4" -i "$1" -vn "${MP3[@]}" "$2"
  echo "built $2"
}

tone() { # tone <out> <dur-s> <aevalsrc-expr>
  "${FF[@]}" -f lavfi -i "aevalsrc='$3':s=44100:d=$2" "${MP3[@]}" "$1"
  echo "built $1"
}

# --- Generated tones (no third-party source) -------------------------------
# Siren: 4 s sweep between 600 and 1200 Hz (two up/down cycles).
want sounds/siren.mp3 && tone sounds/siren.mp3 4 '0.6*sin(2*PI*900*t-600*cos(PI*t))'
# Chime: two decaying notes, 880 Hz then 1320 Hz.
want sounds/chime.mp3 && tone sounds/chime.mp3 1.5 \
  '0.45*sin(2*PI*880*t)*exp(-4*t)+0.45*sin(2*PI*1320*t)*exp(-4*(t-0.4))*gte(t,0.4)'
# Smoke alarm: ISO 8201 "T3" pattern at 3100 Hz, three 0.5 s beeps, 1.5 s pause, twice.
want demo/smoke-alarm.mp3 && tone demo/smoke-alarm.mp3 9 \
  '0.6*sin(2*PI*3100*t)*lt(mod(t,4.5),3)*lt(mod(mod(t,4.5),1),0.5)'

# --- Third-party audio (CC0) ------------------------------------------------
want demo/baby-crying.mp3 && audio "$(fetch \
  'https://upload.wikimedia.org/wikipedia/commons/2/2b/Crying_newborn_baby.ogg' baby-crying.ogg)" \
  demo/baby-crying.mp3 8.5 11
want sounds/bark.mp3 && audio "$(fetch \
  'https://cdn.freesound.org/previews/163/163459_2965892-hq.mp3' bark.mp3)" sounds/bark.mp3 0 3
want sounds/clap.mp3 && audio "$(fetch \
  'https://cdn.freesound.org/previews/208/208875_3899586-hq.mp3' clap.mp3)" sounds/clap.mp3 0 1

# --- Third-party video (public domain) --------------------------------------
# NIST "Christmas Tree Fire: Watered Tree vs. Dry Tree": right (dry-tree) half only, cropped
# to drop the "DRY TREE" caption, the NIST logo and the timer. Living room, nobody in frame.
want demo/fire-unattended.mp4 && {
  src=$(fetch 'https://commons.wikimedia.org/wiki/Special:FilePath/Christmas_Tree_Fire_Watered_Tree_vs._Dry_Tree.webm' nist-tree.webm)
  "${FF[@]}" -ss 10 -t 18 -i "$src" -an -vf "crop=796:448:1110:410,fps=30,format=yuv420p" \
    -c:v libx264 -preset slow -crf 26 -movflags +faststart demo/fire-unattended.mp4
  echo "built demo/fire-unattended.mp4"
}

# --- Owner-filmed (put originals in assets/.cache/owner/) --------------------
declare -A OWNER_START=() OWNER_DUR=([fall]=12 [fire-attended]=15 [cat-counter]=13)   # per-clip trim, seconds
# fall and fire-attended are synthetic 8 s Veo clips from P33 (tools/clipgen), not filmed.
# check.sh wants 10-20.5 s, so lengthen() pads them first: the fall holds its last frame
# (the person lying still) for 4 s; the fireplace plays twice with a 1 s crossfade.
# cat-counter is a synthetic 8 s Veo clip too (Sprint 3 quota): it holds the cat sitting on the counter for 5 s.
lengthen() { # lengthen <name> <src>: echoes a lengthened copy in the cache, or <src> unchanged
  local out="$CACHE/long-$1.mp4"
  case "$1" in
    fall) "${FF[@]}" -i "$2" -an -vf "tpad=stop_mode=clone:stop_duration=4" -c:v libx264 -crf 18 "$out" ;;
    cat-counter) "${FF[@]}" -i "$2" -an -vf "tpad=stop_mode=clone:stop_duration=5" -c:v libx264 -crf 18 "$out" ;;
    fire-attended) "${FF[@]}" -i "$2" -i "$2" -an -filter_complex "[0:v][1:v]xfade=transition=fade:duration=1:offset=7" \
        -c:v libx264 -crf 18 "$out" ;;
    *) echo "$2"; return ;;
  esac
  echo "$out"
}
# Trim points are set when the footage arrives; until then these print "waiting for owner".
for name in cat-counter fall fire-attended; do
  want "demo/$name.mp4" || continue
  if src=$(owner "$name"); then
    src=$(lengthen "$name" "$src")
    video "$src" "demo/$name.mp4" "${OWNER_START[$name]:-0}" "${OWNER_DUR[$name]:-18}"
  fi
done

# P14: the demo hub loops each clip, and person-fallen needs 30 s of stillness, which a 12 s loop
# never gives. This variant holds the fall's last frame 45 s more (57 s), so the rule can fire.
want demo/fall-hold.mp4 && [[ -f demo/fall.mp4 ]] && \
  "${FF[@]}" -i demo/fall.mp4 -an -vf "tpad=stop_mode=clone:stop_duration=45" -c:v libx264 -crf 23 demo/fall-hold.mp4

# P14: the same for the cat. The jump from the seated cat back to the empty counter at each 13 s
# loop start is motion, so a triggered frame of the empty counter took every 10 s cloud slot.
want demo/cat-counter-hold.mp4 && [[ -f demo/cat-counter.mp4 ]] && \
  "${FF[@]}" -i demo/cat-counter.mp4 -an -vf "tpad=stop_mode=clone:stop_duration=30" -c:v libx264 -crf 23 demo/cat-counter-hold.mp4

echo "done"
