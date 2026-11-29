#!/usr/bin/env python3
"""P84: one long Veo clip = an 8 s text-to-video base, then extend calls of +7 s each (spec "How the long clip is made").

Each extend sends only the last 8 s of the clip so far; Veo answers with that input plus 7 s (spike 2026-11-29),
and only the new 7 s are appended. The finished file is moved into <root>/final/<scenario>/ in one step, so the
Drive watcher never sees a half-written clip. Audio scenarios (baby) end as .m4a (the soundtrack only).

    python3 tools/clipgen/p84_long.py <scenario> <variant id> [--target-sec 15] [--seed N] [--root ~/hearthguard-p84]
"""
import argparse, base64, os, shutil, subprocess, sys, tempfile, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import p84_prompts as pr  # noqa: E402

POLL_S = float(os.environ.get("CLIPGEN_POLL_S", "10"))
MAX_POLLS = int(os.environ.get("CLIPGEN_MAX_POLLS", "90"))
BASE_SEC, EXT_SEC, WINDOW_SEC = 8, 7, 8
CRF = os.environ.get("P84_CRF", "28")


def log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def ff(*args) -> None:
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *map(str, args)], check=True)


def duration(p: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                       capture_output=True, text=True)
    return float(r.stdout.strip() or 0)


def extends_for(target_sec: int) -> int:
    return max(0, -(-(target_sec - BASE_SEC) // EXT_SEC))


def params(seed: int, audio: bool, base: bool) -> dict:
    p = {"sampleCount": 1, "aspectRatio": "16:9", "resolution": "720p", "personGeneration": "allow_adult",
         "negativePrompt": pr.NEGATIVE, "seed": seed, "generateAudio": audio}
    if base:
        p["durationSeconds"] = BASE_SEC
    return p


def veo(vx, body: dict) -> bytes | None:
    """Starts one long-running Veo request and waits for it; the video bytes, or None after logging why."""
    start = vx.call("predictLongRunning", body)
    name = start.get("name")
    if not name:
        log(f"request failed: {str(start.get('error', start))[:300]}")
        return None
    op = {}
    for _ in range(MAX_POLLS):
        time.sleep(POLL_S)
        op = vx.call("fetchPredictOperation", {"operationName": name}) or {}
        if op.get("done"):
            break
    else:
        log(f"timed out waiting for {name}")
        return None
    if "error" in op:
        log(f"operation error: {str(op['error'])[:300]}")
        return None
    vids = op.get("response", {}).get("videos") or []
    data = vids[0].get("bytesBase64Encoded") if vids else None
    if not data:
        log(f"no video (filtered: {op.get('response', {}).get('raiMediaFilteredReasons', [])})")
        return None
    return base64.b64decode(data)


def veo_retry(vx, body: dict) -> bytes | None:
    return veo(vx, body) or veo(vx, body)


HQ = ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "14", "-preset", "veryfast", "-r", "24"]


def window(latest: Path, dest: Path) -> None:
    """The last WINDOW_SEC of Veo's latest raw output, encoded once at high quality (the extend input).
    Cut from the raw output, never from the joined clip, so no encode loss accumulates across extends."""
    ff("-sseof", f"-{WINDOW_SEC}", "-i", latest, *HQ, "-c:a", "aac", dest)


def new_tail(ext: Path, input_sec: float, dest: Path) -> None:
    """The seconds Veo added: its output minus the input it was given."""
    ff("-ss", f"{input_sec:.3f}", "-i", ext, *HQ, "-c:a", "aac", dest)


def join(parts: list, dest: Path, work: Path) -> None:
    """All parts in order, encoded once."""
    n = len(parts)
    has_a = all(_has_audio(p) for p in parts)
    ins = [a for p in parts for a in ("-i", p)]
    streams = "".join(f"[{i}:v]" + (f"[{i}:a]" if has_a else "") for i in range(n))
    fc = f"{streams}concat=n={n}:v=1:a={1 if has_a else 0}[v]" + ("[a]" if has_a else "")
    maps = ["-map", "[v]"] + (["-map", "[a]"] if has_a else [])
    ff(*ins, "-filter_complex", fc, *maps, *HQ, *(["-c:a", "aac"] if has_a else []), dest)


def _has_audio(p: Path) -> bool:
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", str(p)],
                       capture_output=True, text=True)
    return bool(r.stdout.strip())


def segment_prompts(segs: list, n_ext: int) -> list:
    """The prompt for the base and each extend. A short clip skips the calm opening segment, so the event fills
    most of it: the base then uses segment 1 rewritten with the full camera style."""
    skip = 1 if n_ext < len(segs) - 1 else 0
    seq = segs[skip:]
    if skip:
        seq = [pr.STYLE + seq[0][len(pr.SAME):]] + seq[1:]
    return [seq[min(i, len(seq) - 1)] for i in range(n_ext + 1)]


def build(scenario: str, variant: dict, target_sec: int, out_root: Path, vx, seed: int = 84, stage: str = "final") -> Path | None:
    """Makes one long clip; returns its path in <stage>/<scenario>/, or None (nothing written there)."""
    scn = pr.SCENARIOS[scenario]
    audio = bool(scn["audio"])
    segs = segment_prompts(variant["segments"], extends_for(target_sec))
    work = Path(tempfile.mkdtemp(prefix=f"{scenario}-", dir=_mk(out_root / "work")))
    try:
        data = veo_retry(vx, {"instances": [{"prompt": segs[0]}], "parameters": params(seed, True, True)})
        if not data:
            return None
        latest = work / "part0.mp4"
        latest.write_bytes(data)
        parts, total = [latest], duration(latest)
        for i in range(1, extends_for(target_sec) + 1):
            win = work / "win.mp4"
            window(latest, win)
            body = {"instances": [{"prompt": segs[i],
                                   "video": {"bytesBase64Encoded": base64.b64encode(win.read_bytes()).decode(), "mimeType": "video/mp4"}}],
                    "parameters": params(seed, True, False)}
            data = veo_retry(vx, body)
            if not data:
                log(f"{scenario}/{variant['id']}: extend {i} failed; clip abandoned")
                return None
            latest = work / f"ext{i}.mp4"
            latest.write_bytes(data)
            tail = work / f"part{i}.mp4"
            new_tail(latest, duration(win), tail)
            parts.append(tail)
            total += duration(tail)
            log(f"{scenario}/{variant['id']}: {total:.1f}s")
        cur = work / "joined.mp4"
        join(parts, cur, work)
        name = f"{variant['id']}-{seed}"
        if audio:
            fin = work / f"{name}.m4a"
            ff("-i", cur, "-vn", "-ac", "1", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", fin)
        else:
            fin = work / f"{name}.mp4"
            ff("-i", cur, "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", CRF, "-preset", "veryfast",
               "-movflags", "+faststart", fin)
        dest_dir = _mk(out_root / stage / scenario)
        dest = dest_dir / fin.name
        os.replace(fin, dest) if fin.stat().st_dev == dest_dir.stat().st_dev else shutil.move(fin, dest)
        return dest
    except subprocess.CalledProcessError as e:
        log(f"{scenario}/{variant['id']}: ffmpeg failed: {e}")
        return None
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _mk(p: Path) -> Path:
    p.mkdir(parents=True, exist_ok=True)
    return p


def main() -> int:
    import generate as cg  # Vertex client, deadline/stop/disk guards
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("scenario", choices=sorted(pr.SCENARIOS))
    ap.add_argument("variant")
    ap.add_argument("--target-sec", type=int, default=int(os.environ.get("P84_TARGET_SEC", "15")))
    ap.add_argument("--seed", type=int, default=84)
    ap.add_argument("--root", type=Path, default=Path(os.environ.get("P84_ROOT", Path.home() / "hearthguard-p84")))
    a = ap.parse_args()
    var = next((v for v in pr.SCENARIOS[a.scenario]["variants"] if v["id"] == a.variant), None)
    if not var:
        log(f"no variant {a.variant}")
        return 2
    token = cg.access_token()
    if not token:
        log(cg.SETUP_HINT)
        return 2
    with tempfile.TemporaryDirectory() as t:
        out = build(a.scenario, var, a.target_sec, a.root, cg.Vertex(token, Path(t)), a.seed)
    print(out or "")
    return 0 if out else 1


if __name__ == "__main__":
    raise SystemExit(main())
