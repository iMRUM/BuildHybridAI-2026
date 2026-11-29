#!/usr/bin/env python3
"""P84: writes assets/generated/P84/LICENSES.md from the published demo-clips manifest (one row per clip).

    python3 tools/clipgen/p84_licenses.py [manifest.json]   # default: read it from Storage with gcloud
"""
import json, os, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent.parent / "assets" / "generated" / "P84" / "LICENSES.md"
MODEL = os.environ.get("CLIPGEN_MODEL", "veo-3.1-generate-001")

HEAD = """# P84 generated demo clips: licenses

Every file below is **Synthetic (generated)** with Veo on Vertex AI (Sprint 3 quota project), made on the owner's Pi
by `tools/clipgen/pi/p84_autogen.py`. The prompts are the segment scripts in `tools/clipgen/p84_prompts.py`, named by
scenario and variant id; the seed is in the file name. The clips live in the judged project's Storage under
`demo-clips/` (public read) and in the owner's Google Drive, not in git (spec
`docs/superpowers/specs/2026-11-29-p84-many-long-demo-clips-design.md`). Gated by Gemini before publishing.

| file | license | model | date | prompt (scenario/variant, seed) | length |
|---|---|---|---|---|---|
"""


def render(manifest: dict, model: str = MODEL) -> str:
    date = (manifest.get("updated") or "")[:10]
    rows = []
    for scenario, entries in sorted(manifest.get("scenarios", {}).items()):
        for e in entries:
            stem = Path(e["file"]).stem
            variant, _, seed = stem.rpartition("-")
            rows.append(f"| `demo-clips/{e['file']}` | Synthetic (generated) | {model} | {date} | {scenario}/{variant}, seed {seed} | {e['sec']} s |")
    return HEAD + "\n".join(rows) + "\n"


def main() -> int:
    if len(sys.argv) > 1:
        m = json.loads(Path(sys.argv[1]).read_text())
    else:
        r = subprocess.run(["gcloud", "storage", "cat", "gs://hearthguard-2026.firebasestorage.app/demo-clips/manifest.json"],
                           capture_output=True, text=True, check=True)
        m = json.loads(r.stdout)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(render(m))
    print(f"wrote {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
