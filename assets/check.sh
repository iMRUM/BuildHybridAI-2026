#!/usr/bin/env bash
# Verifies the demo-media library: every expected file exists, has the
# required format, and has a complete row in LICENSES.md. Exit 1 on any failure.
set -uo pipefail
cd "$(dirname "$0")"

# cat-counter was optional owner footage (2026-11-26); since 2026-11-27 it is a synthetic Veo clip, still checked when present.
OPTIONAL=(demo/cat-counter.mp4)
EXPECTED=(
  demo/fall.mp4
  demo/fall-hold.mp4
  demo/cat-counter-hold.mp4
  demo/fire-unattended.mp4
  demo/fire-attended.mp4
  demo/baby-crying.mp3
  demo/smoke-alarm.mp3
  sounds/bark.mp3
  sounds/siren.mp3
  sounds/clap.mp3
  sounds/chime.mp3
)
MAX_BYTES=$((50 * 1024 * 1024))

fail=0
probe() { ffprobe -v error -select_streams "$1" -show_entries "$2" -of default=nw=1:nk=1 "$3" 2>/dev/null | head -n1; }

check_row() {
  # Row: | file | title | author | source | licence | changes |
  local f="$1" row
  row=$(grep -E "^\|[[:space:]]*\`?${f//./\\.}\`?[[:space:]]*\|" LICENSES.md 2>/dev/null | head -n1)
  [[ -n "$row" ]] || { echo "no LICENSES row"; return 1; }
  IFS='|' read -r _ _ title author source licence _ <<<"$row"
  [[ -n "${author// /}" ]] || { echo "LICENSES row has no author"; return 1; }
  [[ -n "${source// /}" ]] || { echo "LICENSES row has no source"; return 1; }
  [[ "$licence" =~ (CC0|CC-BY|Public domain|generated|owner) ]] || { echo "LICENSES licence not allowed: ${licence}"; return 1; }
  [[ ! "$licence" =~ (NC|ND) ]] || { echo "LICENSES licence is NC/ND: ${licence}"; return 1; }
  return 0
}

for f in "${EXPECTED[@]}" "${OPTIONAL[@]}"; do
  if [[ ! -f "$f" ]]; then
    if [[ " ${OPTIONAL[*]} " == *" $f "* ]]; then echo "SKIP $f (optional, not present)"; else echo "MISSING $f"; fail=1; fi
    continue
  fi
  why=""
  case "$f" in
    *.mp4)
      codec=$(probe v:0 stream=codec_name "$f")
      height=$(probe v:0 stream=height "$f")
      dur=$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$f")
      audio=$(probe a stream=index "$f")
      [[ "$codec" == h264 ]] || why+=" codec=$codec"
      [[ -n "$height" && "$height" -le 720 ]] || why+=" height=$height"
      if [[ "$f" == demo/fall-hold.mp4 || "$f" == demo/cat-counter-hold.mp4 ]]; then   # P14: long last-frame holds for the demo hub
        awk -v d="$dur" 'BEGIN{exit !(d>=40 && d<=70)}' || why+=" duration=$dur"
      else
        awk -v d="$dur" 'BEGIN{exit !(d>=10 && d<=20.5)}' || why+=" duration=$dur"
      fi
      [[ -z "$audio" ]] || why+=" has-audio"
      ;;
    *.mp3)
      ch=$(probe a:0 stream=channels "$f")
      sr=$(probe a:0 stream=sample_rate "$f")
      [[ "$ch" == 1 ]] || why+=" channels=$ch"
      [[ "$sr" == 44100 ]] || why+=" rate=$sr"
      ;;
  esac
  if ! msg=$(check_row "$f"); then why+=" $msg"; fi
  if [[ -n "$why" ]]; then echo "BAD $f:$why"; fail=1; else echo "OK $f"; fi
done

# Only the hosted demo library counts; assets/generated/ holds other items' media.
total=$(find demo sounds -type f -printf '%s\n' | awk '{s+=$1} END{print s+0}')
if (( total >= MAX_BYTES )); then echo "BAD total size $total bytes >= 50 MB"; fail=1
else echo "OK total size $((total / 1024)) KiB"; fi

exit $fail
