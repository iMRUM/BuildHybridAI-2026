#!/usr/bin/env bash
# Rebuilds the harness's extra clips from their sources (licences: LICENSES.md).
#   bash tools/harness/clips/build.sh
# Sources download once into tools/harness/clips/.cache/ (gitignored). P04's demo clips
# (assets/demo/*) are used in place and are not rebuilt here.
set -euo pipefail
cd "$(dirname "$0")"
CACHE=.cache
mkdir -p "$CACHE" visual audio
FF=(ffmpeg -hide_banner -loglevel error -y)
MP3=(-ac 1 -ar 44100 -c:a libmp3lame -q:a 5)

fetch() { # fetch <url> <cache-name>
  local out="$CACHE/$2"
  [[ -s "$out" ]] || curl -fsSL -A 'hearthguard-harness/1.0' -o "$out" "$1" || { rm -f "$out"; echo "download failed: $1" >&2; exit 1; }
  echo "$out"
}
video() { # video <src> <out> <start-s> <dur-s>: H.264, long side <= 640, no audio
  "${FF[@]}" -ss "$3" -t "$4" -i "$1" -an \
    -vf "scale='if(gt(iw,ih),min(640,iw),-2)':'if(gt(iw,ih),-2,min(640,ih))',fps=15,format=yuv420p" \
    -c:v libx264 -preset slow -crf 28 -movflags +faststart "$2"
  echo "built $2"
}
image() { # image <src> <out>: JPEG, long side <= 640
  "${FF[@]}" -i "$1" -vf "scale='if(gt(iw,ih),min(640,iw),-2)':'if(gt(iw,ih),-2,min(640,ih))'" -q:v 4 "$2"
  echo "built $2"
}
audio() { # audio <src> <out> <start-s> <dur-s> [extra -af filters]
  "${FF[@]}" -ss "$3" -t "$4" -i "$1" -vn ${5:+-af "$5"} "${MP3[@]}" "$2"
  echo "built $2"
}
noisy() { # noisy <src> <out> <noise-amp> <gain>: mixes pink noise under a quieter source
  "${FF[@]}" -i "$1" -f lavfi -i "anoisesrc=color=pink:amplitude=$3:sample_rate=44100" \
    -filter_complex "[0:a]volume=$4[a];[a][1:a]amix=inputs=2:duration=first:normalize=0" "${MP3[@]}" "$2"
  echo "built $2"
}

C=https://upload.wikimedia.org/wikipedia/commons
FS=https://cdn.freesound.org/previews

# --- visual: fire positives
video "$(fetch "$C/4/4f/Blue_candle_burning.webm" candle-blue.webm)" visual/candle-blue.mp4 2 4
video "$(fetch "$C/6/65/Pink_candle_burning.webm" candle-pink.webm)" visual/candle-pink.mp4 2 4
video "$(fetch "$C/1/17/White_candle_video.webm" candle-white.webm)" visual/candle-white.mp4 2 4
video "$(fetch "$C/c/cf/ABOedit2015-Video-Fire.webm" fireplace.webm)" visual/fireplace.mp4 0 4
# --- visual: fire negatives (hard ones)
video "$(fetch "$C/9/92/Flameless_candle_1.webm" led-candle-1.webm)" visual/led-candle-1.mp4 1 4
video "$(fetch "$C/0/0b/Flameless_candle_2.webm" led-candle-2.webm)" visual/led-candle-2.mp4 1 4
image "$(fetch https://live.staticflickr.com/5131/5490154356_567c89df34_b.jpg empty-room-lights.jpg)" visual/empty-room-lights.jpg
image "$(fetch https://live.staticflickr.com/5606/14946566483_805968fcc5_b.jpg red-kettle.jpg)" visual/red-kettle.jpg
image "$(fetch https://live.staticflickr.com/4168/34419804081_3ae747a143_b.jpg tea-steam.jpg)" visual/tea-steam.jpg
# --- visual: stove-left-on (P31). Sources: Wikimedia Commons and Flickr (CC0 / public domain)
image "$(fetch "$C/7/71/A_pot_of_rape_cooking_on_stove.jpg" pot-rape.jpg)" visual/stove-pot-rape.jpg
image "$(fetch "$C/e/e7/Steam-boiling_green_asparagus.jpg" asparagus.jpg)" visual/stove-asparagus.jpg
image "$(fetch "$C/c/c9/Two_High_End_Oven_Cooktop_Combinations.jpg" cooktop-two.jpg)" visual/stove-cooktop-off.jpg
image "$(fetch "$C/3/35/Newly_renovated_kitchen_with_cabinets_refrigerator_stove_and_hardwood_floor.jpg" kitchen-renovated.jpg)" visual/stove-kitchen-empty.jpg
image "$(fetch "$C/8/8c/Westinghouse_electric_stove_at_NTM_museum%2C_Prague.jpg" westinghouse.jpg)" visual/stove-electric-off.jpg
video "$(fetch "$C/f/f3/USVI_MVI_5153_-_Modern_stainless_steel_stove_with_granite_countertops_and_a_stand_mixer_in_the_background.webm" usvi-stove.webm)" visual/stove-gas-off.mp4 0 5.3
video "$(fetch "$C/f/f3/USVI_MVI_5153_-_Modern_stainless_steel_stove_with_granite_countertops_and_a_stand_mixer_in_the_background.webm" usvi-stove.webm)" visual/stove-gas-off-2.mp4 5.3 5.4
image "$(fetch "https://upload.wikimedia.org/wikipedia/commons/f/f2/Kitchen_interior_design.jpg" kitchen-design.jpg)" visual/stove-kitchen-gas-off.jpg
image "$(fetch "$C/f/f0/Judith_Station_kitchen_%2814038183230%29.jpg" judith.jpg)" visual/stove-range-cold.jpg
image "$(fetch https://live.staticflickr.com/4723/25082557757_ecfebc82c8_b.jpg housing-decor.jpg)" visual/stove-kitchen-bw.jpg
# positives from Flickr (CC0 / PDM by the author)
image "$(fetch https://live.staticflickr.com/8148/7304588896_85e70280e7_b.jpg tonight-eat.jpg)" visual/stove-pans-bubbling.jpg
image "$(fetch https://live.staticflickr.com/8429/7541231178_2bc5a61a0e_b.jpg gas-burning.jpg)" visual/stove-gas-flame.jpg
# fallback staged clip for the live check: a still of pans bubbling and steaming on a hob, looped 10 s (generated; nobody in frame)
loopvideo() { # loopvideo <src-image> <out> <dur-s>: still looped into H.264, long side <= 640, no audio
  "${FF[@]}" -loop 1 -framerate 15 -t "$3" -i "$1" -an \
    -vf "scale='if(gt(iw,ih),min(640,iw),-2)':'if(gt(iw,ih),-2,min(640,ih))',format=yuv420p" \
    -c:v libx264 -preset slow -crf 28 -movflags +faststart "$2"
  echo "built $2"
}
loopvideo "$CACHE/tonight-eat.jpg" visual/stove-pot-steaming.mp4 10
# --- visual: fall negative
image "$(fetch https://cdn.stocksnap.io/img-thumbs/960w/COUUDH0SZ0.jpg child-kneeling.jpg)" visual/child-kneeling.jpg

# --- audio: smoke-alarm positives
audio "$(fetch "$FS/666/666761_8341638-hq.mp3" smoke-alarm-opal.mp3)" audio/smoke-alarm-real-1.mp3 2 6
audio "$(fetch "$FS/557/557484_8236910-hq.mp3" smoke-alarm-loud.mp3)" audio/smoke-alarm-real-2.mp3 0 6
noisy ../../../assets/demo/smoke-alarm.mp3 audio/smoke-alarm-t3-noisy.mp3 0.08 0.3
# --- audio: baby-crying positives
audio "$(fetch "$FS/151/151085_2661659-hq.mp3" baby-hard.mp3)" audio/baby-crying-2.mp3 1 6
audio "$(fetch "$FS/436/436915_1083532-hq.mp3" baby-loud.mp3)" audio/baby-crying-3.mp3 1 6
noisy ../../../assets/demo/baby-crying.mp3 audio/baby-crying-far.mp3 0.06 0.25
# --- audio: negatives for both
audio "$(fetch "$FS/414/414042_4682356-hq.mp3" cat.mp3)" audio/cat-meow.mp3 0 6
audio "$(fetch "$FS/389/389214_3507073-hq.mp3" microwave.mp3)" audio/microwave-beeps.mp3 0 6
audio "$(fetch "$FS/659/659281_10993842-hq.mp3" kettle.mp3)" audio/kettle-whistle.mp3 4 6
audio "$(fetch "$FS/222/222993_4082826-hq.mp3" talking.mp3)" audio/people-talking.mp3 2 6
audio "$(fetch "$FS/112/112071_682033-hq.mp3" piano.mp3)" audio/piano-music.mp3 10 6
"${FF[@]}" -f lavfi -i "anoisesrc=color=brown:amplitude=0.03:sample_rate=44100:duration=6" "${MP3[@]}" audio/room-tone.mp3 && echo "built audio/room-tone.mp3"

# --- P16: short one-shot events are placed 1 s into 5 s of faint room tone, as a hub mic would hear them
event() { # event <src> <out>
  "${FF[@]}" -f lavfi -i "anoisesrc=color=brown:amplitude=0.01:sample_rate=44100:duration=5" -i "$1" \
    -filter_complex "[1:a]aresample=44100,pan=mono|c0=c0,adelay=1000[e];[0:a][e]amix=inputs=2:duration=first:normalize=0" "${MP3[@]}" "$2"
  echo "built $2"
}
# --- audio: glass-breaking positives
event "$(fetch "$FS/648/648134_13481362-hq.mp3" window-5plus5.mp3)" audio/glass-break-1.mp3
event "$(fetch "$FS/212/212698_2585359-hq.mp3" bottle-dasebr.mp3)" audio/glass-break-2.mp3
audio "$(fetch "$FS/607/607910_9616576-hq.mp3" bottle-ienba.mp3)" audio/glass-break-3.mp3 3 5
event "$(fetch "$FS/512/512246_7704891-hq.mp3" crash-neospica.mp3)" audio/heavy-crash.mp3
noisy audio/glass-break-1.mp3 audio/glass-break-far.mp3 0.04 0.4
# --- audio: call-for-help positives
event "$(fetch "$FS/457/457961_2841496-hq.mp3" help-fabrizio.mp3)" audio/help-shout-1.mp3
event "$(fetch "$FS/315/315843_5372385-hq.mp3" help-melnjay.mp3)" audio/help-shout-2.mp3
audio "$(fetch "$FS/873/873718_9285510-hq.mp3" scream-vanengelen.mp3)" audio/distress-scream.mp3 5.5 6
noisy audio/help-shout-1.mp3 audio/help-shout-far.mp3 0.06 0.25
# --- audio: hard negatives for glass and help
audio "$(fetch "$FS/637/637637_612689-hq.mp3" dishes-kyles.mp3)" audio/dishes-washing.mp3 12 6
audio "$(fetch "$FS/455/455540_1511977-hq.mp3" door-tieswijnen.mp3)" audio/door-slam.mp3 0 5.2
audio "$(fetch "$FS/365/365132_3279490-hq.mp3" cheering.mp3)" audio/crowd-cheering.mp3 1 6
audio "$(fetch "$FS/371/371377_3221239-hq.mp3" children.mp3)" audio/children-playing.mp3 11 6
# TV in the room: dialogue band-limited like a small TV speaker, over a quiet music bed
"${FF[@]}" -ss 8 -t 6 -i "$CACHE/talking.mp3" -ss 20 -t 6 -i "$CACHE/piano.mp3" \
  -filter_complex "[0:a]highpass=f=250,lowpass=f=4000,volume=1.4[d];[1:a]highpass=f=250,lowpass=f=4000,volume=0.25[m];[d][m]amix=inputs=2:duration=first:normalize=0" \
  "${MP3[@]}" audio/tv-dialogue.mp3 && echo "built audio/tv-dialogue.mp3"
