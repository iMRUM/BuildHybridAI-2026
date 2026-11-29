#!/usr/bin/env python3
"""P84: publishes a gated clip to hearthguard-2026's Storage under demo-clips/ and merges it into
demo-clips/manifest.json, the list the hosted demo shuffles through (spec "Publish to Storage").

Runs on the Pi with the lab account (gcloud --configuration hearthguard-quota), which holds
roles/storage.objectAdmin on that one bucket until the freeze. Touches only demo-clips/. Refuses after the
publish freeze, 2026-11-30 14:00 PT, so judges see a fixed set (exit 3).

    python3 tools/clipgen/p84_publish.py add <clip> <scenario> <title> <sec>
    python3 tools/clipgen/p84_publish.py remove <scenario>/<file>
"""
import json, os, re, subprocess, sys, tempfile
from datetime import datetime, timezone
from pathlib import Path

BUCKET = os.environ.get("P84_BUCKET", "hearthguard-2026.firebasestorage.app")
PREFIX = "demo-clips"
FREEZE = datetime.fromisoformat("2026-11-30T14:00:00-08:00")
CONFIG = os.environ.get("P84_GCLOUD_CONFIG", "hearthguard-quota")
SAFE = re.compile(r"^[a-z0-9-]+$")
SAFE_FILE = re.compile(r"^[a-z0-9-]+/[a-z0-9.-]+\.(mp4|m4a)$")


def now() -> datetime:
    raw = os.environ.get("P84_NOW")
    return datetime.fromisoformat(raw.replace("Z", "+00:00")) if raw else datetime.now(timezone.utc)


def check_freeze() -> None:
    if now() >= FREEZE:
        print("refusing: the demo clip set is frozen since 2026-11-30 14:00 PT", file=sys.stderr)
        raise SystemExit(3)


def gcloud(*args, check=True) -> subprocess.CompletedProcess:
    cmd = [os.environ.get("P84_GCLOUD", "gcloud"), *args, f"--configuration={CONFIG}"]
    return subprocess.run(cmd, capture_output=True, text=True, check=check)


def url(rel: str) -> str:
    return f"gs://{BUCKET}/{PREFIX}/{rel}"


def read_manifest() -> dict:
    r = gcloud("storage", "cat", url("manifest.json"), check=False)
    if r.returncode != 0:
        if "matched no objects" in r.stderr or "No URLs matched" in r.stderr or "not found" in r.stderr.lower():
            return {"version": 1, "updated": "", "scenarios": {}}
        raise SystemExit(f"cannot read the manifest: {r.stderr.strip()[:300]}")
    return json.loads(r.stdout)


def write_manifest(m: dict) -> None:
    m["version"], m["updated"] = 1, now().astimezone(timezone.utc).isoformat(timespec="seconds")
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        json.dump(m, f, indent=1)
    try:
        gcloud("storage", "cp", "--cache-control=no-cache", "--content-type=application/json", f.name, url("manifest.json"))
    finally:
        os.unlink(f.name)


def publish(clip: Path, scenario: str, title: str, sec: int) -> None:
    check_freeze()
    if not SAFE.match(scenario) or not SAFE_FILE.match(f"{scenario}/{clip.name}"):
        raise SystemExit(f"refusing: bad name {scenario}/{clip.name}")
    rel = f"{scenario}/{clip.name}"
    ctype = "audio/mp4" if clip.suffix == ".m4a" else "video/mp4"
    gcloud("storage", "cp", f"--content-type={ctype}", "--cache-control=public, max-age=86400", str(clip), url(rel))
    m = read_manifest()
    lst = m.setdefault("scenarios", {}).setdefault(scenario, [])
    if not any(e["file"] == rel for e in lst):
        lst.append({"file": rel, "sec": int(sec), "title": title})
    write_manifest(m)


def remove(rel: str) -> None:
    check_freeze()
    if not SAFE_FILE.match(rel):
        raise SystemExit(f"refusing: bad name {rel}")
    m = read_manifest()
    scenario = rel.split("/", 1)[0]
    m.setdefault("scenarios", {})[scenario] = [e for e in m["scenarios"].get(scenario, []) if e["file"] != rel]
    write_manifest(m)
    gcloud("storage", "rm", url(rel), check=False)


def main(argv: list) -> int:
    if len(argv) == 6 and argv[1] == "add":
        publish(Path(argv[2]), argv[3], argv[4], int(argv[5]))
    elif len(argv) == 3 and argv[1] == "remove":
        remove(argv[2])
    else:
        print(__doc__, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
