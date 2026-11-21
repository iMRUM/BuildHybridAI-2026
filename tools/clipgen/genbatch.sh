#!/usr/bin/env bash
# Generates every prompts.json entry of one batch with N parallel workers, then builds the review copies (P45).
#   bash tools/clipgen/genbatch.sh <batch> [workers]      (run from the repo root, or the Pi's mirror of it)
# Existing outputs are skipped, so a rerun only retries what failed (safety blocks, 429s).
# BUILD_CLIPS / REVIEW_DIR (build_generated.py) choose where the review copies and queue.json go.
set -u
cd "$(dirname "$0")/../.."
batch="$1"; n="${2:-3}"
log=".genlog/$batch"; rm -rf "$log"; mkdir -p "$log"
mapfile -t names < <(python3 -c '
import json,sys
for c in json.load(open("tools/clipgen/prompts.json"))["clips"]:
    if c.get("batch")==sys.argv[1] and "derive" not in c: print(c["name"])' "$batch")
echo "batch $batch: ${#names[@]} to generate, $n workers"
for ((w=0; w<n; w++)); do
  mine=(); for ((i=w; i<${#names[@]}; i+=n)); do mine+=("${names[i]}"); done
  [ ${#mine[@]} -eq 0 ] && continue
  ( python3 tools/clipgen/generate.py "${mine[@]}" > "$log/w$w.out" 2> "$log/w$w.err"; echo "worker $w exit $?" >> "$log/done" ) &
done
wait
cat "$log/done" 2>/dev/null; cat "$log"/*.err 2>/dev/null
python3 tools/clipgen/build_generated.py --only "$batch" 2>&1 | grep -v '^built'
echo "batch $batch finished"
