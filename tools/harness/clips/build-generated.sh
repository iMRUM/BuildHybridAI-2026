#!/usr/bin/env bash
# Builds the harness copies of the generated clips (P33, P45) from tools/clipgen/.out/ and the review queue.
#   python3 tools/clipgen/generate.py && bash tools/harness/clips/build-generated.sh [--only <batch>]
# Kept apart from build.sh so it runs without re-downloading the CC sources. Licences: LICENSES.md.
set -euo pipefail
exec python3 "$(dirname "$0")/../../clipgen/build_generated.py" "$@"
