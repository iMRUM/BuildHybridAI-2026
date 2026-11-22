#!/usr/bin/env python3
"""Generate b-roll (Veo) and music beds (Lyria) for the demo video on the quota project (P51).

Reuses tools/clipgen/generate.py as a module (Vertex client, deadline guard, the Veo path) without
editing it. Outputs go to tools/mediagen/.out/ (gitignored); keep.py copies the owner's picks into
assets/generated/P51/. See tools/mediagen/README.md.
"""
import argparse, base64, importlib.util, json, os, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
PROMPTS = Path(os.environ.get("MEDIAGEN_PROMPTS", HERE / "prompts.json"))
OUT = Path(os.environ.get("MEDIAGEN_OUT", HERE / ".out"))
MUSIC_MODEL = os.environ.get("MEDIAGEN_MUSIC_MODEL", "lyria-002")


def load_clipgen():
    spec = importlib.util.spec_from_file_location("clipgen", REPO / "tools" / "clipgen" / "generate.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


cg = load_clipgen()
cg.OUT = OUT
VIDEO_MODEL = cg.MODEL


def kind(entry: dict) -> str:
    return entry.get("kind", "video")


def model_for(entry: dict) -> str:
    return MUSIC_MODEL if kind(entry) == "music" else VIDEO_MODEL


def out_path(entry: dict) -> Path:
    return OUT / f"{entry['name']}.{'mp3' if kind(entry) == 'music' else 'mp4'}"


def music_body(spec: dict, entry: dict) -> dict:
    return {"instances": [{"prompt": entry["prompt"], "negative_prompt": spec["musicNegativePrompt"],
                           "seed": entry["seed"]}],
            "parameters": {}}


def body_for(spec: dict, entry: dict) -> dict:
    return music_body(spec, entry) if kind(entry) == "music" else cg.request_body(spec, entry)


def generate_music(vx, spec: dict, entry: dict, dest: Path) -> bool:
    name = entry["name"]
    print(f"generating {name} with {MUSIC_MODEL} ...", flush=True)
    resp = vx.call("predict", music_body(spec, entry), MUSIC_MODEL)
    if "error" in resp:
        cg.err(f"{name}: {resp['error'].get('message', resp['error'])}")
        return False
    preds = resp.get("predictions") or []
    # The docs name the field audioContent; other Vertex predict models use bytesBase64Encoded.
    data = (preds[0].get("audioContent") or preds[0].get("bytesBase64Encoded")) if preds else None
    if not data:
        cg.err(f"{name}: no audio returned (blocked or filtered; response keys: {sorted(resp)})")
        return False
    wav = vx.work / "raw.wav"
    wav.write_bytes(base64.b64decode(data))
    return cg.ffmpeg(name, ["-i", str(wav), "-c:a", "libmp3lame", "-b:a", "192k"], dest)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dry-run", action="store_true", help="print the request bodies; send nothing")
    ap.add_argument("--force", action="store_true", help="regenerate outputs that already exist")
    ap.add_argument("--i-know-its-billed", action="store_true", help="allow quota calls after the deadline")
    ap.add_argument("names", nargs="*")
    a = ap.parse_args()
    cg.BILLED_OK = a.i_know_its_billed

    spec = json.loads(PROMPTS.read_text())
    entries = {e["name"]: e for e in spec["entries"]}
    names = a.names or list(entries)
    unknown = [n for n in names if n not in entries]
    if unknown:
        cg.err(f"unknown entry: {', '.join(unknown)} (see {PROMPTS})")
        return 2

    if a.dry_run:
        for n in names:
            print(json.dumps(body_for(spec, entries[n]), indent=2))
        return 0

    OUT.mkdir(parents=True, exist_ok=True)
    need = []
    for n in names:
        p = out_path(entries[n])
        if a.force or not (p.exists() and p.stat().st_size > 0):
            need.append(n)
        else:
            print(f"exists: {p} (skip; --force to redo)")

    ok = True
    if need:
        cg.check_deadline(cg.now())
        token = cg.access_token()
        if not token:
            cg.err(cg.SETUP_HINT)
            return 1
        with tempfile.TemporaryDirectory() as work:
            vx = cg.Vertex(token, Path(work))
            for n in need:
                vx.token = cg.access_token() or vx.token  # a long batch on the Pi gets fresh tokens
                e = entries[n]
                if kind(e) == "music":
                    ok = generate_music(vx, spec, e, out_path(e)) and ok
                else:
                    ok = cg.generate(vx, spec, e, out_path(e)) and ok
    return 0 if ok and all(out_path(entries[n]).exists() for n in names) else 1


if __name__ == "__main__":
    sys.exit(main())
