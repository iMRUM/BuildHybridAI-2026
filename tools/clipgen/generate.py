#!/usr/bin/env python3
"""Generates synthetic demo clips with Veo on Vertex AI (P33, spec §10.4). Setup: README.md.

  python3 tools/clipgen/generate.py [--dry-run] [--force] [--deliver DIR] [name ...]

Writes tools/clipgen/.out/<name>.mp4 with the audio stripped. --deliver DIR copies each clip
to DIR/assets/.cache/owner/<name>.mp4 (P04's owner-footage folder). Existing outputs are
skipped unless --force, so a rerun never pays twice. Exits 0 only if every named clip exists.
"""
import argparse, base64, json, os, shlex, shutil, subprocess, sys, tempfile, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROMPTS = HERE / "prompts.json"
OUT = Path(os.environ.get("CLIPGEN_OUT", HERE / ".out"))
CURL = os.environ.get("CLIPGEN_CURL", "curl")
TOKEN_CMD = os.environ.get("CLIPGEN_TOKEN_CMD", "gcloud auth print-access-token --configuration hearthguard-quota")
POLL_S = float(os.environ.get("CLIPGEN_POLL_S", "10"))
MAX_POLLS = int(os.environ.get("CLIPGEN_MAX_POLLS", "90"))
MODEL = os.environ.get("CLIPGEN_MODEL", "veo-3.1-fast-generate-001")
PROJECT = os.environ.get("CLIPGEN_PROJECT", "fbailogic26vrt-3058")
REGION = "us-central1"
SETUP_HINT = ("no access token. Sign in once: gcloud auth login --no-launch-browser "
              "--configuration hearthguard-quota (see tools/clipgen/README.md)")


def err(msg: str) -> None:
    print(msg, file=sys.stderr)


def request_body(spec: dict, clip: dict) -> dict:
    return {
        "instances": [{"prompt": clip["prompt"]}],
        "parameters": {
            "sampleCount": 1, "durationSeconds": 8, "aspectRatio": "16:9", "resolution": "720p",
            "generateAudio": False, "personGeneration": "allow_adult",
            "negativePrompt": spec["negativePrompt"], "seed": clip["seed"],
        },
    }


class Vertex:
    def __init__(self, token: str, work: Path):
        self.token, self.work = token, work
        self.base = (f"https://{REGION}-aiplatform.googleapis.com/v1/projects/{PROJECT}"
                     f"/locations/{REGION}/publishers/google/models/{MODEL}")

    def call(self, endpoint: str, body: dict) -> dict:
        req = self.work / "req.json"
        req.write_text(json.dumps(body))
        r = subprocess.run([CURL, "-sS", "-X", "POST", "-H", f"Authorization: Bearer {self.token}",
                            "-H", "Content-Type: application/json", "--data-binary", f"@{req}",
                            f"{self.base}:{endpoint}"], capture_output=True, text=True)
        if r.returncode != 0:
            return {"error": {"message": f"curl failed: {r.stderr.strip()[:300]}"}}
        try:
            return json.loads(r.stdout)
        except json.JSONDecodeError:
            return {"error": {"message": f"bad response: {r.stdout[:300]}"}}


def generate(vx: Vertex, spec: dict, clip: dict, dest: Path) -> bool:
    name = clip["name"]
    print(f"generating {name} with {MODEL} ...", flush=True)
    start = vx.call("predictLongRunning", request_body(spec, clip))
    op_name = start.get("name")
    if not op_name:
        err(f"{name}: request failed: {start.get('error', {}).get('message', start)}")
        return False
    op = {}
    for _ in range(MAX_POLLS):
        time.sleep(POLL_S)
        op = vx.call("fetchPredictOperation", {"operationName": op_name})
        if op.get("done"):
            break
    else:
        err(f"{name}: timed out waiting for {op_name}")
        return False
    if "error" in op:
        err(f"{name}: {op['error'].get('message', op['error'])}")
        return False
    resp = op.get("response", {})
    videos = resp.get("videos") or []
    data = videos[0].get("bytesBase64Encoded") if videos else None
    if not data:
        err(f"{name}: no video returned (filtered by safety: {resp.get('raiMediaFilteredCount', 0)}; "
            f"reasons: {resp.get('raiMediaFilteredReasons', [])})")
        return False
    raw = vx.work / "raw.mp4"
    raw.write_bytes(base64.b64decode(data))
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(raw), "-an",
                        "-c:v", "copy", "-movflags", "+faststart", str(dest)], capture_output=True, text=True)
    if r.returncode != 0:
        dest.unlink(missing_ok=True)
        err(f"{name}: ffmpeg failed: {r.stderr.strip()[:300]}")
        return False
    print(f"wrote {dest} ({dest.stat().st_size / 1e6:.1f} MB)")
    return True


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dry-run", action="store_true", help="print the request bodies; send nothing")
    ap.add_argument("--force", action="store_true", help="regenerate clips that already exist")
    ap.add_argument("--deliver", metavar="DIR", help="copy clips to DIR/assets/.cache/owner/")
    ap.add_argument("names", nargs="*")
    a = ap.parse_args()

    spec = json.loads(PROMPTS.read_text())
    clips = {c["name"]: c for c in spec["clips"]}
    names = a.names or list(clips)
    unknown = [n for n in names if n not in clips]
    if unknown:
        err(f"unknown clip: {', '.join(unknown)} (see prompts.json)")
        return 2

    if a.dry_run:
        for n in names:
            print(json.dumps(request_body(spec, clips[n]), indent=2))
        return 0

    OUT.mkdir(parents=True, exist_ok=True)
    need = []
    for n in names:
        p = OUT / f"{n}.mp4"
        if a.force or not (p.exists() and p.stat().st_size > 0):
            need.append(n)
        else:
            print(f"exists: {p} (skip; --force to redo)")

    ok = True
    if need:
        t = subprocess.run(shlex.split(TOKEN_CMD), capture_output=True, text=True)
        token = t.stdout.strip()
        if t.returncode != 0 or not token:
            err(SETUP_HINT)
            return 1
        with tempfile.TemporaryDirectory() as work:
            vx = Vertex(token, Path(work))
            for n in need:
                ok = generate(vx, spec, clips[n], OUT / f"{n}.mp4") and ok

    if a.deliver:
        dest = Path(a.deliver) / "assets" / ".cache" / "owner"
        dest.mkdir(parents=True, exist_ok=True)
        for n in names:
            src = OUT / f"{n}.mp4"
            if src.exists():
                shutil.copyfile(src, dest / src.name)
                print(f"delivered {dest / src.name}")

    return 0 if ok and all((OUT / f"{n}.mp4").exists() for n in names) else 1


if __name__ == "__main__":
    sys.exit(main())
