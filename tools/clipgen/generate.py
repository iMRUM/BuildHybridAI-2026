#!/usr/bin/env python3
"""Generates synthetic demo clips with Veo on Vertex AI (P33, spec §10.4). Setup: README.md.

  python3 tools/clipgen/generate.py [--dry-run] [--force] [--deliver DIR] [name ...]

Writes tools/clipgen/.out/<name>.mp4 with the audio stripped (kind "audio": <name>.mp3, the
soundtrack only). Refuses billed calls (after 2026-11-30 14:00 PT, the Sprint 3 quota end, or on any project but the quota one) unless --i-know-its-billed. --deliver DIR copies each clip
to DIR/assets/.cache/owner/<name>.mp4 (P04's owner-footage folder). Existing outputs are
skipped unless --force, so a rerun never pays twice. Exits 0 only if every named clip exists.
"""
import argparse, base64, json, os, shlex, shutil, subprocess, sys, tempfile, time
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROMPTS = Path(os.environ.get("CLIPGEN_PROMPTS", HERE / "prompts.json"))
OUT = Path(os.environ.get("CLIPGEN_OUT", HERE / ".out"))
CURL = os.environ.get("CLIPGEN_CURL", "curl")
TOKEN_CMD = os.environ.get("CLIPGEN_TOKEN_CMD", "gcloud auth print-access-token --configuration hearthguard-quota")
POLL_S = float(os.environ.get("CLIPGEN_POLL_S", "10"))
MAX_POLLS = int(os.environ.get("CLIPGEN_MAX_POLLS", "90"))
RETRIES = int(os.environ.get("CLIPGEN_RETRIES", "4"))  # after a 429
BACKOFF_S = float(os.environ.get("CLIPGEN_BACKOFF_S", "30"))
MODEL = os.environ.get("CLIPGEN_MODEL", "veo-3.1-fast-generate-001")
# Checked on the quota project 2026-11-21 (P45): the Gemini 3 image previews are not served there.
STILL_MODEL = os.environ.get("CLIPGEN_STILL_MODEL", "gemini-2.5-flash-image")
TTS_MODEL = os.environ.get("CLIPGEN_TTS_MODEL", "gemini-3.8-flash-lite-tts")
QUOTA_PROJECT = "fb-ailogic26vrt-3323"
PROJECT = os.environ.get("CLIPGEN_PROJECT", QUOTA_PROJECT)
REGION = "us-central1"
# Vertex serves gemini-3.8-flash-lite-tts only on the global endpoint (P98, checked 2026-11-30: 404 in us-central1).
TTS_REGION = os.environ.get("CLIPGEN_TTS_REGION", "global")
# The Sprint 3 quota is free only until this moment; later calls are billed.
DEADLINE = datetime(2026, 11, 30, 14, 0, 0, tzinfo=ZoneInfo("America/Los_Angeles"))
SCREEN_TERMS = ("screens", "television", "phone")
TEXT_TERMS = ("text", "captions", "subtitles", "signage", "printed labels")
SETUP_HINT = ("no access token. Sign in once: gcloud auth login --no-launch-browser "
              "--configuration hearthguard-quota (see tools/clipgen/README.md)")


def err(msg: str) -> None:
    print(msg, file=sys.stderr)


def access_token() -> str:
    t = subprocess.run(shlex.split(TOKEN_CMD), capture_output=True, text=True)
    return t.stdout.strip() if t.returncode == 0 else ""


def now() -> datetime:
    """The clock, re-read before every request. CLIPGEN_NOW_FILE or CLIPGEN_NOW (ISO 8601) fake it in tests."""
    f = os.environ.get("CLIPGEN_NOW_FILE")
    raw = Path(f).read_text().strip() if f else os.environ.get("CLIPGEN_NOW")
    return datetime.fromisoformat(raw.replace("Z", "+00:00")) if raw else datetime.now(timezone.utc)


BILLED_OK = False  # set by --i-know-its-billed


def check_deadline(t: datetime) -> None:
    if t > DEADLINE and not BILLED_OK:
        err("refusing: the quota ends 2026-11-30 14:00 PT and later calls are billed "
            "(pass --i-know-its-billed to send anyway)")
        raise SystemExit(3)


def check_project() -> None:
    """Any project but the free quota one is billed (P98): it needs the same explicit opt-in."""
    if PROJECT != QUOTA_PROJECT and not BILLED_OK:
        err(f"refusing: project {PROJECT} is billed, not the free quota project "
            "(pass --i-know-its-billed to send anyway)")
        raise SystemExit(3)


def check_stop(t: datetime) -> None:
    """CLIPGEN_STOP_AT (ISO 8601): the autonomous Pi loop's own cutoff (P53). --i-know-its-billed does not bypass it."""
    raw = os.environ.get("CLIPGEN_STOP_AT")
    if raw and t >= datetime.fromisoformat(raw.replace("Z", "+00:00")):
        err(f"refusing: stop time reached ({raw})")
        raise SystemExit(3)


def check_disk(path: Path) -> None:
    """CLIPGEN_MIN_FREE_GB: refuse before a request when the output disk is this close to full (P53)."""
    raw = os.environ.get("CLIPGEN_MIN_FREE_GB")
    if not raw:
        return
    path.mkdir(parents=True, exist_ok=True)
    free = shutil.disk_usage(path).free / 1e9
    if free < float(raw):
        err(f"refusing: disk floor reached ({free:.1f} GB free, floor {raw} GB)")
        raise SystemExit(4)


def check_all(t: datetime) -> None:
    check_deadline(t)
    check_project()
    check_stop(t)
    check_disk(OUT)


def negative_prompt(spec: dict, clip: dict) -> str:
    drop = (SCREEN_TERMS if clip.get("allowScreens") else ()) + (TEXT_TERMS if clip.get("allowText") else ())
    terms = [t.strip() for t in spec["negativePrompt"].split(",")]
    return ", ".join(t for t in terms if t not in drop)


def kind(clip: dict) -> str:
    return clip.get("kind", "video")


def out_paths(clip: dict) -> list:
    n, k = clip["name"], kind(clip)
    if k == "still":
        return [OUT / f"{n}-{i}.jpg" for i in range(1, int(clip.get("variants", 1)) + 1)]
    return [OUT / f"{n}.{'mp4' if k == 'video' else 'mp3'}"]


def request_body(spec: dict, clip: dict) -> dict:
    return {
        "instances": [{"prompt": clip["prompt"]}],
        "parameters": {
            "sampleCount": 1, "durationSeconds": 8, "aspectRatio": "16:9", "resolution": "720p",
            "generateAudio": kind(clip) == "audio", "personGeneration": "allow_adult",
            "negativePrompt": negative_prompt(spec, clip), "seed": clip["seed"],
        },
    }


def still_body(spec: dict, clip: dict, i: int = 1) -> dict:
    text = f"{clip['prompt']} Avoid: {negative_prompt(spec, clip)}."
    return {"contents": [{"role": "user", "parts": [{"text": text}]}],
            "generationConfig": {"responseModalities": ["IMAGE"], "imageConfig": {"aspectRatio": "16:9"}}}


def split_style(prompt: str) -> tuple:
    """(style, text): the 3.8 TTS models read text verbatim (P98), so a prompt's delivery note before
    the first ": " ("Shout loudly: Help!") becomes the style and only the rest is spoken."""
    style, sep, text = prompt.partition(": ")
    return (style.strip(), text.strip()) if sep else ("", prompt)


def tts_body(clip: dict) -> dict:
    style, text = split_style(clip["prompt"])
    part = {"text": text, **({"speechMetadata": {"style": style}} if style else {})}
    return {"contents": [{"role": "user", "parts": [part]}],
            "generationConfig": {"responseModalities": ["AUDIO"], "speechConfig": {
                "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": clip["voice"]}}}}}


def body_for(spec: dict, clip: dict) -> dict:
    k = kind(clip)
    return still_body(spec, clip) if k == "still" else tts_body(clip) if k == "tts" else request_body(spec, clip)


class Vertex:
    def __init__(self, token: str, work: Path):
        self.token, self.work = token, work

    @staticmethod
    def base_for(model: str) -> str:
        region = TTS_REGION if model == TTS_MODEL else REGION
        host = "aiplatform.googleapis.com" if region == "global" else f"{region}-aiplatform.googleapis.com"
        return f"https://{host}/v1/projects/{PROJECT}/locations/{region}/publishers/google/models/{model}"

    def call(self, endpoint: str, body: dict, model: str = MODEL) -> dict:
        """One request; a 429 (rate limit) is retried RETRIES times after BACKOFF_S, 2*BACKOFF_S, ... (P53)."""
        for attempt in range(RETRIES + 1):
            resp = self.send(endpoint, body, model)
            e = resp.get("error") or {}
            if not (e.get("code") == 429 or e.get("status") == "RESOURCE_EXHAUSTED") or attempt == RETRIES:
                return resp
            time.sleep(BACKOFF_S * (attempt + 1))
        return resp

    def send(self, endpoint: str, body: dict, model: str) -> dict:
        if endpoint != "fetchPredictOperation":
            check_all(now())
        req = self.work / "req.json"
        req.write_text(json.dumps(body))
        r = subprocess.run([CURL, "-sS", "-X", "POST", "-H", f"Authorization: Bearer {self.token}",
                            "-H", "Content-Type: application/json", "--data-binary", f"@{req}",
                            f"{self.base_for(model)}:{endpoint}"], capture_output=True, text=True)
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
    if kind(clip) == "audio":  # keep the soundtrack, drop the picture
        args = ["-ss", str(clip.get("audioStartSec", 1)), "-i", str(raw), "-vn", "-ac", "1", "-b:a", "96k", "-t", "6"]
    else:
        args = ["-i", str(raw), "-an", "-c:v", "copy", "-movflags", "+faststart"]
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args, str(dest)],
                       capture_output=True, text=True)
    if r.returncode != 0:
        dest.unlink(missing_ok=True)
        err(f"{name}: ffmpeg failed: {r.stderr.strip()[:300]}")
        return False
    print(f"wrote {dest} ({dest.stat().st_size / 1e6:.1f} MB)")
    return True


def inline_data(name: str, resp: dict):
    """The first inlineData part of a generateContent answer, or None after reporting why not."""
    if "error" in resp:
        err(f"{name}: {resp['error'].get('message', resp['error'])}")
        return None
    cands = resp.get("candidates") or []
    for part in (cands[0].get("content", {}).get("parts", []) if cands else []):
        if "inlineData" in part:
            return part["inlineData"]
    why = resp.get("promptFeedback", {}).get("blockReason") or (cands[0].get("finishReason") if cands else None)
    err(f"{name}: nothing returned (blocked: {why or 'no reason given'})")
    return None


def ffmpeg(name: str, args: list, dest: Path) -> bool:
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args, str(dest)],
                       capture_output=True, text=True)
    if r.returncode != 0:
        dest.unlink(missing_ok=True)
        err(f"{name}: ffmpeg failed: {r.stderr.strip()[:300]}")
        return False
    print(f"wrote {dest} ({dest.stat().st_size / 1e3:.0f} kB)")
    return True


def generate_still(vx: Vertex, spec: dict, clip: dict, force: bool) -> bool:
    ok = True
    for i, dest in enumerate(out_paths(clip), 1):
        if not force and dest.exists() and dest.stat().st_size > 0:
            continue
        print(f"generating {clip['name']} #{i} with {STILL_MODEL} ...", flush=True)
        data = inline_data(clip["name"], vx.call("generateContent", still_body(spec, clip, i), STILL_MODEL))
        if not data:
            ok = False
            continue
        raw = vx.work / "raw.img"
        raw.write_bytes(base64.b64decode(data["data"]))
        ok = ffmpeg(clip["name"], ["-i", str(raw), "-vf", "scale='min(1024,iw)':-2", "-q:v", "3"], dest) and ok
    return ok


def generate_tts(vx: Vertex, clip: dict, dest: Path) -> bool:
    print(f"generating {clip['name']} with {TTS_MODEL} ({clip['voice']}) ...", flush=True)
    data = inline_data(clip["name"], vx.call("generateContent", tts_body(clip), TTS_MODEL))
    if not data:
        return False
    rate = "24000"
    for bit in data.get("mimeType", "").replace(";", " ").split():
        if bit.startswith("rate="):
            rate = bit[5:]
    audio = base64.b64decode(data["data"])
    if audio[:4] == b"RIFF":  # the 3.8 models answer a WAV file, whatever the mimeType says (P98)
        raw = vx.work / "raw.wav"
        raw.write_bytes(audio)
        return ffmpeg(clip["name"], ["-i", str(raw), "-ac", "1", "-b:a", "96k"], dest)
    raw = vx.work / "raw.pcm"
    raw.write_bytes(audio)
    return ffmpeg(clip["name"], ["-f", "s16le", "-ar", rate, "-ac", "1", "-i", str(raw), "-ac", "1", "-b:a", "96k"], dest)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--dry-run", action="store_true", help="print the request bodies; send nothing")
    ap.add_argument("--force", action="store_true", help="regenerate clips that already exist")
    ap.add_argument("--deliver", metavar="DIR", help="copy clips to DIR/assets/.cache/owner/")
    ap.add_argument("--i-know-its-billed", action="store_true", help="allow billed calls: after the quota deadline, or on any project but the quota one")
    ap.add_argument("names", nargs="*")
    a = ap.parse_args()
    global BILLED_OK
    BILLED_OK = a.i_know_its_billed

    spec = json.loads(PROMPTS.read_text())
    clips = {c["name"]: c for c in spec["clips"]}
    names = a.names or list(clips)
    unknown = [n for n in names if n not in clips]
    if unknown:
        err(f"unknown clip: {', '.join(unknown)} (see prompts.json)")
        return 2
    for n in names:
        if kind(clips[n]) == "tts" and not split_style(clips[n]["prompt"])[1]:
            err(f"clip {n}: nothing to say after the style in its prompt ({clips[n]['prompt']!r})")
            return 2

    if a.dry_run:
        for n in names:
            print(json.dumps(body_for(spec, clips[n]), indent=2))
        return 0

    OUT.mkdir(parents=True, exist_ok=True)
    need = []
    for n in names:
        ps = out_paths(clips[n])
        if a.force or not all(p.exists() and p.stat().st_size > 0 for p in ps):
            need.append(n)
        else:
            print(f"exists: {', '.join(map(str, ps))} (skip; --force to redo)")

    ok = True
    if need:
        check_all(now())
        token = access_token()
        if not token:
            err(SETUP_HINT)
            return 1
        with tempfile.TemporaryDirectory() as work:
            vx = Vertex(token, Path(work))
            for n in need:
                # Re-read before each clip: a long batch on the Pi gets fresh 1-hour tokens pushed to it.
                vx.token = access_token() or vx.token
                c, k = clips[n], kind(clips[n])
                if k == "still":
                    ok = generate_still(vx, spec, c, a.force) and ok
                elif k == "tts":
                    ok = generate_tts(vx, c, out_paths(c)[0]) and ok
                else:
                    ok = generate(vx, spec, c, out_paths(c)[0]) and ok

    if a.deliver:
        dest = Path(a.deliver) / "assets" / ".cache" / "owner"
        dest.mkdir(parents=True, exist_ok=True)
        for n in names:
            src = OUT / f"{n}.mp4"
            if src.exists():
                shutil.copyfile(src, dest / src.name)
                print(f"delivered {dest / src.name}")

    return 0 if ok and all(p.exists() for n in names for p in out_paths(clips[n])) else 1


if __name__ == "__main__":
    sys.exit(main())
