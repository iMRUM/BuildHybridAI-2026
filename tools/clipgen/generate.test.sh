#!/usr/bin/env bash
# Offline tests for tools/clipgen/generate.py (a fake curl stands in for Vertex AI).
#   bash tools/clipgen/generate.test.sh
set -u
here="$(cd "$(dirname "$0")" && pwd)"
script="$here/generate.py"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
fail=0
ok() { echo "ok   $1"; }
bad() { echo "FAIL $1${2:+ ($2)}"; fail=1; }

# A 1 s test video with an audio track, as the fake model's output.
ffmpeg -hide_banner -loglevel error -y -f lavfi -i testsrc=size=320x180:rate=10 \
  -f lavfi -i sine=frequency=440 -t 1 -c:v libx264 -c:a aac -shortest "$tmp/sample.mp4"
base64 -w0 "$tmp/sample.mp4" > "$tmp/sample.b64"
# A PNG still and 0.5 s of 24 kHz PCM, as the fake image and TTS models' output.
ffmpeg -hide_banner -loglevel error -y -f lavfi -i testsrc=size=1600x900 -frames:v 1 "$tmp/sample.png"
base64 -w0 "$tmp/sample.png" > "$tmp/png.b64"
ffmpeg -hide_banner -loglevel error -y -f lavfi -i sine=frequency=300:sample_rate=24000 -t 0.5 -f s16le -ac 1 "$tmp/sample.pcm"
base64 -w0 "$tmp/sample.pcm" > "$tmp/pcm.b64"
# 3.8 TTS answers a WAV file (P98). The fake labels it L16 at 24 kHz but it is 48 kHz: read as raw PCM it would last 1 s.
ffmpeg -hide_banner -loglevel error -y -f lavfi -i sine=frequency=300:sample_rate=48000 -t 0.5 -ac 1 "$tmp/sample.wav"
base64 -w0 "$tmp/sample.wav" > "$tmp/wav.b64"

# Fake curl: logs the URL and body, answers by endpoint and FAKE_MODE.
cat > "$tmp/curl" <<'EOF'
#!/usr/bin/env bash
url=""; body=""
while [ $# -gt 0 ]; do
  case "$1" in
    -d|--data|--data-binary) body="$2"; shift 2 ;;
    -H|-X|-o|-w) shift 2 ;;
    http*) url="$1"; shift ;;
    *) shift ;;
  esac
done
[ "${body:0:1}" = "@" ] && body="$(cat "${body:1}")"
echo "$url" >> "$FAKE_DIR/urls"
case "$url" in
  *:generateContent)
    echo "$body" >> "$FAKE_DIR/bodies"
    if [ "$FAKE_MODE" = filtered ]; then echo '{"promptFeedback":{"blockReason":"SAFETY"}}'; exit 0; fi
    if [ -n "${FAKE_BUSY:-}" ]; then  # the first FAKE_BUSY requests get a 429
      b=$(cat "$FAKE_DIR/busy" 2>/dev/null || echo 0); echo $((b+1)) > "$FAKE_DIR/busy"
      if [ "$b" -lt "$FAKE_BUSY" ]; then echo '{"error":{"code":429,"message":"Resource exhausted. Please try again later.","status":"RESOURCE_EXHAUSTED"}}'; exit 0; fi
    fi
    case "$body" in
      *'"IMAGE"'*) printf '{"candidates":[{"content":{"parts":[{"inlineData":{"mimeType":"image/png","data":"%s"}}]}}]}' "$(cat "$FAKE_DIR/png.b64")" ;;
      *'"AUDIO"'*) [ "$FAKE_MODE" = wav ] && { printf '{"candidates":[{"content":{"parts":[{"inlineData":{"mimeType":"audio/L16;codec=pcm;rate=24000","data":"%s"}}]}}]}' "$(cat "$FAKE_DIR/wav.b64")"; exit 0; }
                   printf '{"candidates":[{"content":{"parts":[{"inlineData":{"mimeType":"audio/l16; rate=24000; channels=1","data":"%s"}}]}}]}' "$(cat "$FAKE_DIR/pcm.b64")" ;;
    esac ;;
  *:predictLongRunning) echo "$body" >> "$FAKE_DIR/bodies"; [ -n "${FAKE_ADVANCE:-}" ] && echo "$FAKE_ADVANCE" > "$CLIPGEN_NOW_FILE"; echo '{"name":"op/1"}' ;;
  *:fetchPredictOperation)
    n=$(cat "$FAKE_DIR/polls" 2>/dev/null || echo 0); echo $((n+1)) > "$FAKE_DIR/polls"
    if [ "$n" -eq 0 ]; then echo '{"name":"op/1","done":false}'; exit 0; fi
    case "$FAKE_MODE" in
      ok) printf '{"name":"op/1","done":true,"response":{"videos":[{"bytesBase64Encoded":"%s","mimeType":"video/mp4"}]}}' "$(cat "$FAKE_DIR/sample.b64")" ;;
      filtered) echo '{"name":"op/1","done":true,"response":{"raiMediaFilteredCount":1}}' ;;
      error) echo '{"name":"op/1","done":true,"error":{"code":403,"message":"Permission denied"}}' ;;
    esac ;;
esac
EOF
chmod +x "$tmp/curl"

run() { # run <case-dir> <args...>: runs the script against the fake; stderr in <case-dir>/err
  local d="$1"; shift; mkdir -p "$d"; cp "$tmp/sample.b64" "$tmp/png.b64" "$tmp/pcm.b64" "$tmp/wav.b64" "$d/"
  FAKE_DIR="$d" FAKE_MODE="${FAKE_MODE:-ok}" CLIPGEN_CURL="$tmp/curl" CLIPGEN_TOKEN_CMD="${CLIPGEN_TOKEN_CMD:-echo faketoken}" \
    CLIPGEN_POLL_S=0 CLIPGEN_OUT="$d/out" python3 "$script" "$@" > "$d/stdout" 2> "$d/err"
}
calls() { if [ -e "$1/urls" ]; then grep -c "${2:-:predictLongRunning}" "$1/urls"; else echo 0; fi; }

# dry_run_body
d="$tmp/dry"; run "$d" --dry-run fall; rc=$?
if [ $rc -eq 0 ] && python3 -c '
import json,sys
b=json.load(open(sys.argv[1])); p=b["parameters"]
assert p["durationSeconds"]==8 and p["aspectRatio"]=="16:9" and p["resolution"]=="720p"
assert p["sampleCount"]==1 and p["generateAudio"] is False and p["personGeneration"]=="allow_adult"
assert "storageUri" not in p and len(b["instances"][0]["prompt"])>20' "$d/stdout" 2>/dev/null && [ ! -e "$d/urls" ]; then
  ok dry_run_body; else bad dry_run_body "rc $rc"; fi

# ok_writes_file, audio_stripped
d="$tmp/ok"; run "$d" fall; rc=$?
if [ $rc -eq 0 ] && [ -s "$d/out/fall.mp4" ]; then ok ok_writes_file; else bad ok_writes_file "rc $rc: $(head -c 300 "$d/err")"; fi
if [ -s "$d/out/fall.mp4" ] && [ -z "$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$d/out/fall.mp4")" ] \
   && [ -n "$(ffprobe -v error -select_streams v -show_entries stream=index -of csv=p=0 "$d/out/fall.mp4")" ]; then
  ok audio_stripped; else bad audio_stripped; fi

# skip_existing: rerun makes no request; --force makes one
rm -f "$d/urls" "$d/polls"; run "$d" fall; rc=$?
if [ $rc -eq 0 ] && [ "$(calls "$d")" = "0" ]; then ok skip_existing; else bad skip_existing "rc $rc, calls $(calls "$d")"; fi
rm -f "$d/urls" "$d/polls"; run "$d" --force fall; rc=$?
if [ $rc -eq 0 ] && [ "$(calls "$d")" = "1" ]; then ok force_regenerates; else bad force_regenerates "rc $rc, calls $(calls "$d")"; fi

# deliver_copies (file already generated: copies only, no request)
rm -f "$d/urls" "$d/polls"; run "$d" --deliver "$tmp/p04" fall; rc=$?
if [ $rc -eq 0 ] && [ -s "$tmp/p04/assets/.cache/owner/fall.mp4" ] && [ "$(calls "$d")" = "0" ]; then
  ok deliver_copies; else bad deliver_copies "rc $rc"; fi

# filtered_reported
d="$tmp/filt"; FAKE_MODE=filtered run "$d" fall; rc=$?
if [ $rc -ne 0 ] && grep -q "filtered by safety" "$d/err" && [ ! -e "$d/out/fall.mp4" ]; then
  ok filtered_reported; else bad filtered_reported "rc $rc"; fi

# filtered prompt does not stop the others: two names, both filtered -> two requests
d="$tmp/filt2"; FAKE_MODE=filtered run "$d" fall fall-b; rc=$?
if [ $rc -ne 0 ] && [ "$(calls "$d")" = "2" ]; then ok failure_continues; else bad failure_continues "rc $rc, calls $(calls "$d")"; fi

# error_reported
d="$tmp/err"; FAKE_MODE=error run "$d" fall; rc=$?
if [ $rc -ne 0 ] && grep -q "Permission denied" "$d/err" && [ ! -e "$d/out/fall.mp4" ]; then
  ok error_reported; else bad error_reported "rc $rc"; fi

# no_token_stops
d="$tmp/tok"; CLIPGEN_TOKEN_CMD=false run "$d" fall; rc=$?
if [ $rc -ne 0 ] && grep -q "gcloud auth login" "$d/err" && [ ! -e "$d/urls" ]; then
  ok no_token_stops; else bad no_token_stops "rc $rc"; fi

# unknown_name
d="$tmp/unk"; run "$d" nope; rc=$?
if [ $rc -eq 2 ]; then ok unknown_name; else bad unknown_name "rc $rc"; fi

# prompts.json lists the five clips
names=$(python3 -c 'import json,sys; print(",".join(c["name"] for c in json.load(open(sys.argv[1]))["clips"]))' "$here/prompts.json" 2>/dev/null)
case "$names" in "fall,fall-b,fall-c,fire-attended,fire-attended-b"*) names_ok=1 ;; *) names_ok=0 ;; esac
if [ $names_ok = 1 ]; then ok prompts_listed; else bad prompts_listed "$names"; fi

# --- P45: kinds and deadline guard. A temporary prompts file keeps these independent of prompts.json.
P45="$tmp/p45-prompts.json"
cat > "$P45" <<'JSON'
{"negativePrompt": "text, captions, signage, printed labels, screens, television, phone, children",
 "clips": [
  {"name": "a1", "kind": "audio", "seed": 1, "prompt": "A smoke alarm beeping in a quiet kitchen, heard from the hallway."},
  {"name": "a2", "kind": "audio", "seed": 2, "prompt": "A glass tumbler dropped onto a tiled kitchen floor and shattering."},
  {"name": "s1", "kind": "still", "variants": 2, "allowText": true, "prompt": "A plain hand-written sign on a kitchen wall that says no fire here."},
  {"name": "t1", "kind": "tts", "voice": "Kore", "prompt": "Shout, frightened and loud: Help!"},
  {"name": "t2", "kind": "tts", "voice": "Kore", "prompt": "Help me"},
  {"name": "t3", "kind": "tts", "voice": "Kore", "prompt": "Calmly: Note: the door"},
  {"name": "tv", "seed": 3, "allowScreens": true, "prompt": "A living room with a television showing a fireplace video, nobody there."}
 ]}
JSON
prun() { CLIPGEN_PROMPTS="$P45" run "$@"; }

# audio_kind_body: dry run asks for sound
d="$tmp/akb"; prun "$d" --dry-run a1; rc=$?
if [ $rc -eq 0 ] && python3 -c 'import json,sys; b=json.load(open(sys.argv[1])); assert b["parameters"]["generateAudio"] is True' "$d/stdout" 2>/dev/null; then
  ok audio_kind_body; else bad audio_kind_body "rc $rc"; fi

# audio_writes_mp3: an mp3 with audio and no video
d="$tmp/amp3"; prun "$d" a1; rc=$?
if [ $rc -eq 0 ] && [ -s "$d/out/a1.mp3" ] && [ -n "$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$d/out/a1.mp3")" ] \
   && [ -z "$(ffprobe -v error -select_streams v -show_entries stream=index -of csv=p=0 "$d/out/a1.mp3")" ]; then
  ok audio_writes_mp3; else bad audio_writes_mp3 "rc $rc: $(head -c 300 "$d/err")"; fi

# negative_prompt_allow_screens: screens allowed only where asked
d="$tmp/nps"; prun "$d" --dry-run tv a1; rc=$?
if [ $rc -eq 0 ] && python3 -c '
import json,sys
dec=json.JSONDecoder(); s=open(sys.argv[1]).read().strip(); bodies=[]
while s: o,i=dec.raw_decode(s); bodies.append(o); s=s[i:].strip()
tv,a1=[b["parameters"]["negativePrompt"] for b in bodies]
assert "television" not in tv and "screens" not in tv and "children" in tv
assert "television" in a1' "$d/stdout" 2>/dev/null; then ok negative_prompt_allow_screens; else bad negative_prompt_allow_screens "rc $rc"; fi

# deadline_refuses: after 2026-11-30 14:00 PT, no request and exit 3
d="$tmp/dl"; CLIPGEN_NOW=2026-12-01T08:00:00Z prun "$d" a1; rc=$?
if [ $rc -eq 3 ] && grep -q "2026-11-30 14:00 PT" "$d/err" && [ "$(calls "$d")" = "0" ]; then ok deadline_refuses; else bad deadline_refuses "rc $rc"; fi

# deadline_guard_per_request: the clock passes the cutoff after the first request
d="$tmp/dlr"; mkdir -p "$d"; echo 2026-11-29T20:00:00Z > "$d/now"
CLIPGEN_NOW_FILE="$d/now" FAKE_ADVANCE=2026-12-01T09:00:00Z prun "$d" a1 a2; rc=$?
if [ $rc -eq 3 ] && [ "$(calls "$d")" = "1" ]; then ok deadline_guard_per_request; else bad deadline_guard_per_request "rc $rc, calls $(calls "$d")"; fi

# deadline_override: --i-know-its-billed sends it anyway
d="$tmp/dlo"; CLIPGEN_NOW=2026-12-01T08:00:00Z prun "$d" --i-know-its-billed a1; rc=$?
if [ $rc -eq 0 ] && [ "$(calls "$d")" = "1" ]; then ok deadline_override; else bad deadline_override "rc $rc"; fi

# still_body_shape: image request with the relaxed avoid-list folded into the text
d="$tmp/sbs"; prun "$d" --dry-run s1; rc=$?
if [ $rc -eq 0 ] && python3 -c '
import json,sys
b=json.load(open(sys.argv[1])); g=b["generationConfig"]; t=b["contents"][0]["parts"][0]["text"]
assert g["responseModalities"]==["IMAGE"] and g["imageConfig"]["aspectRatio"]=="16:9"
assert "no fire here" in t and "Avoid:" in t and "signage" not in t and "children" in t' "$d/stdout" 2>/dev/null; then
  ok still_body_shape; else bad still_body_shape "rc $rc"; fi

# still_writes_variants: two JPEGs, two requests, long side <= 1024
d="$tmp/sv"; prun "$d" s1; rc=$?
w=$(ffprobe -v error -select_streams v -show_entries stream=width -of csv=p=0 "$d/out/s1-2.jpg" 2>/dev/null)
if [ $rc -eq 0 ] && [ -s "$d/out/s1-1.jpg" ] && [ -s "$d/out/s1-2.jpg" ] && [ "$(calls "$d" :generateContent)" = "2" ] && [ "${w:-0}" -le 1024 ] && [ "${w:-0}" -gt 0 ]; then
  ok still_writes_variants; else bad still_writes_variants "rc $rc, w $w: $(head -c 300 "$d/err")"; fi

# still_skip_existing: both variants present -> no request
rm -f "$d/urls"; prun "$d" s1; rc=$?
if [ $rc -eq 0 ] && [ "$(calls "$d" :generateContent)" = "0" ]; then ok still_skip_existing; else bad still_skip_existing "rc $rc"; fi

# still_filtered_reported
d="$tmp/sf"; FAKE_MODE=filtered prun "$d" s1; rc=$?
if [ $rc -ne 0 ] && grep -q "SAFETY" "$d/err" && [ ! -e "$d/out/s1-1.jpg" ]; then ok still_filtered_reported; else bad still_filtered_reported "rc $rc"; fi

# tts_body_voice
d="$tmp/tb"; prun "$d" --dry-run t1; rc=$?
if [ $rc -eq 0 ] && python3 -c '
import json,sys
b=json.load(open(sys.argv[1])); g=b["generationConfig"]
assert g["responseModalities"]==["AUDIO"] and g["speechConfig"]["voiceConfig"]["prebuiltVoiceConfig"]["voiceName"]=="Kore"
assert b["contents"][0]["parts"][0]["text"]=="Help!"' "$d/stdout" 2>/dev/null; then
  ok tts_body_voice; else bad tts_body_voice "rc $rc"; fi

# --- P98: 3.8 TTS reads text verbatim, so the style before the first ": " goes in speechMetadata.
d="$tmp/tss"; prun "$d" --dry-run t1; rc=$?
if [ $rc -eq 0 ] && python3 -c '
import json,sys
p=json.load(open(sys.argv[1]))["contents"][0]["parts"][0]
assert p=={"text":"Help!","speechMetadata":{"style":"Shout, frightened and loud"}}, p' "$d/stdout" 2>/dev/null; then
  ok tts_body_style_split; else bad tts_body_style_split "rc $rc"; fi

d="$tmp/tns"; prun "$d" --dry-run t2; rc=$?
if [ $rc -eq 0 ] && python3 -c '
import json,sys
p=json.load(open(sys.argv[1]))["contents"][0]["parts"][0]
assert p=={"text":"Help me"}, p' "$d/stdout" 2>/dev/null; then
  ok tts_body_no_style; else bad tts_body_no_style "rc $rc"; fi

d="$tmp/tfc"; prun "$d" --dry-run t3; rc=$?
if [ $rc -eq 0 ] && python3 -c '
import json,sys
p=json.load(open(sys.argv[1]))["contents"][0]["parts"][0]
assert p=={"text":"Note: the door","speechMetadata":{"style":"Calmly"}}, p' "$d/stdout" 2>/dev/null; then
  ok tts_body_first_colon_only; else bad tts_body_first_colon_only "rc $rc"; fi

# tts_wav_reply: a WAV reply (even labelled L16) is decoded as WAV, not as raw PCM
d="$tmp/twav"; FAKE_MODE=wav prun "$d" t1; rc=$?
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$d/out/t1.mp3" 2>/dev/null)
ch=$(ffprobe -v error -select_streams a -show_entries stream=channels -of csv=p=0 "$d/out/t1.mp3" 2>/dev/null)
if [ $rc -eq 0 ] && [ "$ch" = "1" ] && python3 -c 'import sys; assert 0.4 <= float(sys.argv[1]) <= 0.7' "${dur:-0}"; then
  ok tts_wav_reply; else bad tts_wav_reply "rc $rc ch $ch dur $dur: $(head -c 300 "$d/err")"; fi

# billed_project_refused: a project other than the quota one needs --i-know-its-billed, even before the deadline
d="$tmp/bp"; CLIPGEN_PROJECT=hearthguard-2026 CLIPGEN_NOW=2026-11-30T12:00:00Z prun "$d" t1; rc=$?
if [ $rc -eq 3 ] && grep -q -- "--i-know-its-billed" "$d/err" && [ "$(calls "$d" :generateContent)" = "0" ]; then ok billed_project_refused; else bad billed_project_refused "rc $rc"; fi
d="$tmp/bpo"; CLIPGEN_PROJECT=hearthguard-2026 CLIPGEN_NOW=2026-11-30T12:00:00Z prun "$d" --i-know-its-billed t1; rc=$?
if [ $rc -eq 0 ] && [ "$(calls "$d" :generateContent)" = "1" ] && grep -q "projects/hearthguard-2026/" "$d/urls"; then ok billed_project_override; else bad billed_project_override "rc $rc"; fi
# tts_empty_text_refused: a style with nothing after it ("Shout: ") is refused before any request (P109)
cat > "$tmp/empty.json" <<'EOF'
{"clips": [{"name": "t4", "kind": "tts", "voice": "Kore", "prompt": "Shout: "}]}
EOF
d="$tmp/tet"; CLIPGEN_PROMPTS="$tmp/empty.json" run "$d" t4; rc=$?
d2="$tmp/tetd"; CLIPGEN_PROMPTS="$tmp/empty.json" run "$d2" --dry-run t4; rc2=$?
if [ $rc -eq 2 ] && [ $rc2 -eq 2 ] && grep -q "t4" "$d/err" && grep -q "nothing to say" "$d/err" && [ "$(calls "$d" :generateContent)" = "0" ]; then
  ok tts_empty_text_refused; else bad tts_empty_text_refused "rc $rc dry $rc2: $(head -c 200 "$d/err")"; fi
# billed_help: the flag's help says it also unlocks any project but the quota one (P109)
if python3 "$script" --help | tr -s ' \n' ' ' | grep -q "any project but the quota one"; then ok billed_help; else bad billed_help; fi

# tts_region_global: TTS goes to the global endpoint by default (the only one serving 3.8 TTS); other kinds keep us-central1
d="$tmp/trg"; prun "$d" t1 a1; rc=$?
if [ $rc -eq 0 ] && grep -q "^https://aiplatform.googleapis.com/v1/projects/[^/]*/locations/global/publishers/google/models/gemini-3.8-flash-lite-tts:generateContent$" "$d/urls" \
   && grep -q "^https://us-central1-aiplatform.googleapis.com/.*/locations/us-central1/.*:predictLongRunning$" "$d/urls"; then
  ok tts_region_global; else bad tts_region_global "rc $rc: $(cat "$d/urls" 2>/dev/null | head -3)"; fi

# tts_writes_mp3: mono mp3
d="$tmp/tw"; prun "$d" t1; rc=$?
ch=$(ffprobe -v error -select_streams a -show_entries stream=channels -of csv=p=0 "$d/out/t1.mp3" 2>/dev/null)
if [ $rc -eq 0 ] && [ "$ch" = "1" ]; then ok tts_writes_mp3; else bad tts_writes_mp3 "rc $rc ch $ch: $(head -c 300 "$d/err")"; fi

# tts_filtered_reported
d="$tmp/tf"; FAKE_MODE=filtered prun "$d" t1; rc=$?
if [ $rc -ne 0 ] && grep -q "SAFETY" "$d/err" && [ ! -e "$d/out/t1.mp3" ]; then ok tts_filtered_reported; else bad tts_filtered_reported "rc $rc"; fi

# token_refreshed_per_clip: a token refreshed mid-batch (pushed to the Pi) is used for the next clip
d="$tmp/tok2"; mkdir -p "$d"; echo 0 > "$d/n"
cat > "$tmp/tokcmd" <<'EOF'
#!/usr/bin/env bash
n=$(( $(cat "$TOKDIR/n") + 1 )); echo $n > "$TOKDIR/n"; echo "tok$n"
EOF
chmod +x "$tmp/tokcmd"
TOKDIR="$d" CLIPGEN_TOKEN_CMD="$tmp/tokcmd" prun "$d" a1 a2; rc=$?
if [ $rc -eq 0 ] && [ "$(cat "$d/n")" -ge 2 ]; then ok token_refreshed_per_clip; else bad token_refreshed_per_clip "rc $rc, token runs $(cat "$d/n")"; fi

# --- P53: stop time and disk floor (the autonomous Pi loop). No request and a distinct exit code.
d="$tmp/stop"; CLIPGEN_STOP_AT=2026-11-22T09:00:00-08:00 CLIPGEN_NOW=2026-11-22T18:00:00Z prun "$d" --i-know-its-billed a1; rc=$?
if [ $rc -eq 3 ] && grep -q "stop time reached" "$d/err" && [ "$(calls "$d")" = "0" ]; then ok stop_at_refuses; else bad stop_at_refuses "rc $rc"; fi
d="$tmp/stopok"; CLIPGEN_STOP_AT=2026-11-22T09:00:00-08:00 CLIPGEN_NOW=2026-11-22T16:00:00Z prun "$d" a1; rc=$?
if [ $rc -eq 0 ] && [ "$(calls "$d")" = "1" ]; then ok stop_at_before_sends; else bad stop_at_before_sends "rc $rc"; fi
d="$tmp/busy"; FAKE_BUSY=2 CLIPGEN_BACKOFF_S=0 prun "$d" t1; rc=$?
if [ $rc -eq 0 ] && [ -s "$d/out/t1.mp3" ] && [ "$(calls "$d" :generateContent)" = "3" ]; then ok retries_after_429; else bad retries_after_429 "rc $rc, calls $(calls "$d" :generateContent)"; fi
d="$tmp/busy9"; FAKE_BUSY=99 CLIPGEN_BACKOFF_S=0 CLIPGEN_RETRIES=3 prun "$d" t1; rc=$?
if [ $rc -ne 0 ] && [ "$(calls "$d" :generateContent)" = "4" ]; then ok gives_up_after_retries; else bad gives_up_after_retries "rc $rc, calls $(calls "$d" :generateContent)"; fi
d="$tmp/disk"; CLIPGEN_MIN_FREE_GB=1000000 prun "$d" a1; rc=$?
if [ $rc -eq 4 ] && grep -q "disk floor reached" "$d/err" && [ "$(calls "$d")" = "0" ]; then ok disk_floor_refuses; else bad disk_floor_refuses "rc $rc"; fi

exit $fail
