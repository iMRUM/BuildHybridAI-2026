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
  *:predictLongRunning) echo "$body" >> "$FAKE_DIR/bodies"; echo '{"name":"op/1"}' ;;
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
  local d="$1"; shift; mkdir -p "$d"; cp "$tmp/sample.b64" "$d/"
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
if [ "$names" = "fall,fall-b,fall-c,fire-attended,fire-attended-b" ]; then ok prompts_listed; else bad prompts_listed "$names"; fi

exit $fail
