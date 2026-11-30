#!/usr/bin/env python3
"""Generate media on the quota project: b-roll (Veo) and music (Lyria) for the video (P51); SVG line art, illustrations and UI sounds (P43).

Reuses tools/clipgen/generate.py as a module (Vertex client, deadline guard, the Veo path) without
editing it. Outputs go to tools/mediagen/.out/ (gitignored); keep.py copies the owner's picks into
assets/generated/P51/. See tools/mediagen/README.md.
"""
import argparse, base64, importlib.util, json, os, re, shutil, subprocess, sys, tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
PROMPTS = Path(os.environ.get("MEDIAGEN_PROMPTS", HERE / "prompts.json"))
OUT = Path(os.environ.get("MEDIAGEN_OUT", HERE / ".out"))
MUSIC_MODEL = os.environ.get("MEDIAGEN_MUSIC_MODEL", "lyria-002")
# Gemini text models answer on the quota project only through the global endpoint (P43 probe, 2026-11-22:
# gemini-3.8-flash 200 on global, 404 on us-central1; gemini-2.5-pro and the pro previews 404 everywhere).
SVG_MODEL = os.environ.get("MEDIAGEN_SVG_MODEL", "gemini-3.8-flash")
IMAGE_MODEL = os.environ.get("MEDIAGEN_IMAGE_MODEL", "gemini-2.5-flash-image")
IMAGE_MAX_BYTES = 120_000


def load_clipgen():
    spec = importlib.util.spec_from_file_location("clipgen", REPO / "tools" / "clipgen" / "generate.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


cg = load_clipgen()
cg.OUT = OUT
VIDEO_MODEL = cg.MODEL


class GlobalVertex(cg.Vertex):
    """clipgen's Vertex client on the global endpoint (Gemini text models)."""

    @staticmethod
    def base_for(model: str) -> str:
        return (f"https://aiplatform.googleapis.com/v1/projects/{cg.PROJECT}"
                f"/locations/global/publishers/google/models/{model}")


def kind(entry: dict) -> str:
    return entry.get("kind", "video")


MODELS = {"music": lambda: MUSIC_MODEL, "sound": lambda: MUSIC_MODEL, "svg": lambda: SVG_MODEL,
          "image": lambda: IMAGE_MODEL}
EXT = {"music": "mp3", "sound": "mp3", "svg": "svg", "image": "webp"}


def model_for(entry: dict) -> str:
    return MODELS.get(kind(entry), lambda: VIDEO_MODEL)()


def out_path(entry: dict) -> Path:
    return OUT / f"{entry['name']}.{EXT.get(kind(entry), 'mp4')}"


def negative_for(spec: dict, entry: dict) -> str:
    k = kind(entry)
    if k in ("music", "sound"):
        return spec["musicNegativePrompt"]
    if k == "svg":
        return spec["svgRules"]
    if k == "image":
        return spec["imageNegativePrompt"]
    return cg.negative_prompt(spec, entry)


def music_body(spec: dict, entry: dict) -> dict:
    return {"instances": [{"prompt": entry["prompt"], "negative_prompt": spec["musicNegativePrompt"],
                           "seed": entry["seed"]}],
            "parameters": {}}


def svg_body(spec: dict, entry: dict) -> dict:
    text = (f"{entry['prompt']}\n{spec['svgRules']}\nRoot viewBox: {entry['viewBox']}. Reply with the SVG only.")
    return {"contents": [{"role": "user", "parts": [{"text": text}]}],
            "generationConfig": {"temperature": 0.4}}


def image_body(spec: dict, entry: dict) -> dict:
    text = f"{entry['prompt']} Avoid: {spec['imageNegativePrompt']}."
    return {"contents": [{"role": "user", "parts": [{"text": text}]}],
            "generationConfig": {"responseModalities": ["IMAGE"], "seed": entry["seed"],
                                 "imageConfig": {"aspectRatio": entry["aspectRatio"]}}}


def body_for(spec: dict, entry: dict) -> dict:
    k = kind(entry)
    if k in ("music", "sound"):
        return music_body(spec, entry)
    if k == "svg":
        return svg_body(spec, entry)
    if k == "image":
        return image_body(spec, entry)
    return cg.request_body(spec, entry)


SVG_NS = "{http://www.w3.org/2000/svg}"
BANNED_TAGS = ("script", "foreignObject", "text", "image")


def svg_problems(text: str, view_box: str) -> list:
    """Why an SVG from the model is unsafe or off-spec; empty when it may be saved."""
    try:
        root = ET.fromstring(text)
    except ET.ParseError as e:
        return [f"not XML: {e}"]
    problems = []
    if root.tag.replace(SVG_NS, "") != "svg":
        problems.append("root is not svg")
    if " ".join(root.get("viewBox", "").split()) != " ".join(view_box.split()):
        problems.append(f"viewBox is {root.get('viewBox')!r}, wanted {view_box!r}")
    for el in root.iter():
        tag = el.tag.split("}")[-1]
        if tag in BANNED_TAGS:
            problems.append(f"<{tag}> not allowed")
        for attr, val in el.attrib.items():
            name = attr.split("}")[-1]
            if name.lower().startswith("on"):
                problems.append(f"{name} attribute not allowed (onload-style handler)")
            if name == "href" and not val.startswith("#"):
                problems.append(f"href to {val!r} not allowed")
    return problems


def extract_svg(reply: str) -> str:
    start, end = reply.find("<svg"), reply.rfind("</svg>")
    return reply[start:end + len("</svg>")] if start >= 0 and end > start else reply.strip()


def first_text(name: str, resp: dict):
    if "error" in resp:
        cg.err(f"{name}: {resp['error'].get('message', resp['error'])}")
        return None
    cands = resp.get("candidates") or []
    for part in (cands[0].get("content", {}).get("parts", []) if cands else []):
        if "text" in part:
            return part["text"]
    cg.err(f"{name}: no text returned (blocked: {resp.get('promptFeedback', {}).get('blockReason')})")
    return None


def generate_svg(vx, spec: dict, entry: dict, dest: Path) -> bool:
    name = entry["name"]
    print(f"generating {name} with {SVG_MODEL} ...", flush=True)
    reply = first_text(name, GlobalVertex(vx.token, vx.work).call("generateContent", svg_body(spec, entry), SVG_MODEL))
    if reply is None:
        return False
    svg = extract_svg(reply)
    problems = svg_problems(svg, entry["viewBox"])
    if problems:
        cg.err(f"{name}: rejected: {'; '.join(problems)}")
        return False
    dest.write_text(svg + "\n")
    if shutil.which("svgo"):
        subprocess.run(["svgo", "--multipass", "-q", str(dest)], capture_output=True)
        if svg_problems(dest.read_text(), entry["viewBox"]):  # never keep an svgo result that fails the checks
            dest.write_text(svg + "\n")
    print(f"wrote {dest}")
    return True


def generate_image(vx, spec: dict, entry: dict, dest: Path) -> bool:
    name = entry["name"]
    print(f"generating {name} with {IMAGE_MODEL} ...", flush=True)
    data = cg.inline_data(name, vx.call("generateContent", image_body(spec, entry), IMAGE_MODEL))
    if not data:
        return False
    raw = vx.work / "raw.img"
    raw.write_bytes(base64.b64decode(data["data"]))
    for width, q in ((1600, 70), (1600, 50), (1200, 50), (960, 40)):
        if not cg.ffmpeg(name, ["-i", str(raw), "-vf", f"scale='min({width},iw)':-2", "-c:v", "libwebp",
                                "-q:v", str(q)], dest):
            return False
        if dest.stat().st_size <= IMAGE_MAX_BYTES:
            return True
    dest.unlink(missing_ok=True)
    cg.err(f"{name}: could not get under {IMAGE_MAX_BYTES} bytes")
    return False


def generate_sound(vx, spec: dict, entry: dict, dest: Path) -> bool:
    """A short UI sound: Lyria makes a clip; ffmpeg cuts lengthSec from startSec, fades and normalises it."""
    full = vx.work / f"{entry['name']}-full.mp3"
    if not generate_music(vx, spec, entry, full):
        return False
    length = float(entry["lengthSec"])
    af = (f"afade=t=in:d=0.02,afade=t=out:st={max(length - 0.25, 0):.2f}:d=0.25,"
          "loudnorm=I=-24:TP=-3,apad")
    return cg.ffmpeg(entry["name"], ["-ss", str(entry["startSec"]), "-i", str(full), "-af", af, "-t", str(length),
                                     "-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "64k"], dest)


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
    ap.add_argument("--i-know-its-billed", action="store_true", help="allow billed calls: after the quota deadline, or on any project but the quota one")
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
                k = kind(e)
                if k == "music":
                    ok = generate_music(vx, spec, e, out_path(e)) and ok
                elif k == "sound":
                    ok = generate_sound(vx, spec, e, out_path(e)) and ok
                elif k == "svg":
                    ok = generate_svg(vx, spec, e, out_path(e)) and ok
                elif k == "image":
                    ok = generate_image(vx, spec, e, out_path(e)) and ok
                else:
                    ok = cg.generate(vx, spec, e, out_path(e)) and ok
    return 0 if ok and all(out_path(entries[n]).exists() for n in names) else 1


if __name__ == "__main__":
    sys.exit(main())
