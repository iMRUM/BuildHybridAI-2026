#!/usr/bin/env python3
"""Builds the harness copies of generated clips (P33, P45) from tools/clipgen/.out/ and writes the
review queue (tools/clipgen/review/queue.json) for every labelled entry that was built.

  python3 tools/clipgen/build_generated.py [--only <batch>]

video -> clips/visual/gen-<name>.mp4 (≤640 px, 15 fps, no audio); still -> clips/visual/gen-<name>-<i>.jpg
(≤640 px); audio/tts -> clips/audio/gen-<name>.mp3 (mono). An entry with "derive" builds
clips/audio/gen-<name>.mp3 from another entry's output ("from") or a file ("fromFile"): volume, pink noise
under it, and an optional extra filter, as build.sh's `noisy` does. Licences: tools/harness/clips/LICENSES.md.
"""
import argparse, hashlib, json, os, shutil, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROMPTS = Path(os.environ.get("CLIPGEN_PROMPTS", HERE / "prompts.json"))
OUT = Path(os.environ.get("CLIPGEN_OUT", HERE / ".out"))
CLIPS = Path(os.environ.get("BUILD_CLIPS", HERE.parent / "harness" / "clips"))
REVIEW = Path(os.environ.get("REVIEW_DIR", HERE / "review"))
FF = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]
MP3 = ["-ac", "1", "-ar", "44100", "-c:a", "libmp3lame", "-q:a", "5"]
MISSING: list = []


def kind(clip: dict) -> str:
    return "derived" if "derive" in clip else clip.get("kind", "video")


def harness_files(clip: dict) -> list:
    """(source, destination) pairs for one prompts.json entry."""
    n, k = clip["name"], kind(clip)
    if k == "still":
        return [(OUT / f"{n}-{i}.jpg", CLIPS / "visual" / f"gen-{n}-{i}.jpg")
                for i in range(1, int(clip.get("variants", 1)) + 1)]
    if k == "video":
        return [(OUT / f"{n}.mp4", CLIPS / "visual" / f"gen-{n}.mp4")]
    if k == "derived":
        d = clip["derive"]
        src = Path(d["fromFile"]) if "fromFile" in d else OUT / f"{d['from']}.mp3"
        return [(src, CLIPS / "audio" / f"gen-{n}.mp3")]
    return [(OUT / f"{n}.mp3", CLIPS / "audio" / f"gen-{n}.mp3")]


def derive_args(d: dict, src: Path, dest: Path) -> list:
    chain = f"volume={d.get('volume', 1)}" + (f",{d['filter']}" if d.get("filter") else "")
    return [*FF, "-i", str(src), "-f", "lavfi", "-i",
            f"anoisesrc=color=pink:amplitude={d.get('noise', 0)}:sample_rate=44100",
            "-filter_complex", f"[0:a]{chain}[a];[a][1:a]amix=inputs=2:duration=first:normalize=0",
            "-t", "6", *MP3, str(dest)]


def build_args(clip: dict, src: Path, dest: Path) -> list:
    k = kind(clip)
    if k == "video":  # unchanged from P33's build-generated.sh
        return [*FF, "-i", str(src), "-an", "-t", "8", "-vf", "scale='min(640,iw)':-2,fps=15,format=yuv420p",
                "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-movflags", "+faststart", str(dest)]
    if k == "still":
        return [*FF, "-i", str(src), "-vf", "scale='min(640,iw)':-2", "-q:v", "3", str(dest)]
    if k == "derived":
        return derive_args(clip["derive"], src, dest)
    return [*FF, "-i", str(src), "-t", "6", *MP3, str(dest)]


def build(clips: list, only) -> list:
    built = []
    for c in clips:
        if only and c.get("batch") != only:
            continue
        for src, dest in harness_files(c):
            if not src.exists():
                if dest.exists():  # built earlier (P33's raw outputs are not kept); leave it as it is
                    continue
                MISSING.append(f"{c['name']}: missing {src}")
                continue
            # P53: the Pi loop rebuilds each batch every pass; skip copies newer than their source.
            if kind(c) != "derived" and dest.exists() and dest.stat().st_mtime >= src.stat().st_mtime:
                continue
            dest.parent.mkdir(parents=True, exist_ok=True)
            # Build into a hidden temp file (same extension, so ffmpeg picks the format) and rename on success, so a
            # failed or killed ffmpeg never leaves a partial copy that the mtime skip would keep (P53 review).
            tmp = dest.with_name(f".tmp-{dest.name}")
            r = subprocess.run(build_args(c, src, tmp), capture_output=True, text=True)
            if r.returncode != 0:
                tmp.unlink(missing_ok=True)
                MISSING.append(f"{c['name']}: ffmpeg failed: {(r.stderr or '').strip()[:200]}")
                continue
            os.replace(tmp, dest)
            built.append(dest)
            print(f"built {dest.relative_to(CLIPS)}")
    return built


def write_atomic(path: Path, text: str) -> None:
    """Two Pi lanes rebuild the queue concurrently: readers must never see a half-written file."""
    tmp = path.with_name(f".tmp-{os.getpid()}-{path.name}")
    tmp.write_text(text)
    os.replace(tmp, path)


def _hash(s: str) -> int:
    return int(hashlib.sha256(s.encode()).hexdigest(), 16)


def sample_ids(clips: list) -> set:
    """P53's label-check sample (harness ids): every P53 file whose hash is 0 mod 4 (about 25%), plus, for each
    (rule, label) class, the two lowest-hash files among the round-1 entries. Both parts depend only on fixed
    inputs, so the sample never shrinks as round-2 clips are added."""
    ids, classes = set(), {}
    for c in clips:
        if not c.get("batch", "").startswith("p53") or not c.get("labels"):
            continue
        for _, dest in harness_files(c):
            if _hash(dest.stem) % 4 == 0:
                ids.add(dest.stem)
            if c["batch"].startswith("p53-"):
                for cls in c["labels"].items():
                    classes.setdefault(cls, []).append(dest.stem)
    for members in classes.values():
        ids.update(sorted(members, key=_hash)[:2])
    return ids


def queue_entries(clips: list) -> list:
    """One review entry per built harness file of each labelled entry. P53 entries carry `p53`, `sampled`, and
    a `flag` from review/flags.json (disagreements after the cloud run)."""
    fp = REVIEW / "flags.json"
    flags = json.loads(fp.read_text()) if fp.exists() else {}
    sample = sample_ids(clips)
    q = []
    for c in clips:
        if not c.get("labels"):
            continue
        k = kind(c)
        for _, dest in harness_files(c):
            if not dest.exists():
                continue
            e = {"id": dest.stem, "file": str(dest.relative_to(CLIPS)),
                 "kind": "audio" if k in ("tts", "derived") else k, "batch": c.get("batch", ""),
                 "prompt": c.get("prompt") or f"derived from {c['derive'].get('from') or c['derive'].get('fromFile')}: "
                                              f"{json.dumps(c['derive'])}",
                 "labels": c["labels"], "room": c.get("room", ""), "source": c["name"]}
            for f in ("unattended", "frames"):
                if f in c:
                    e[f] = c[f]
            if c.get("batch", "").startswith("p53"):
                e["p53"] = True
                e["sampled"] = dest.stem in sample
            if dest.stem in flags:
                e["flag"] = flags[dest.stem]
            q.append(e)
    return q


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--only", metavar="BATCH", help="build only this batch (the queue still lists every built clip)")
    a = ap.parse_args()
    clips = json.loads(PROMPTS.read_text())["clips"]
    build(clips, a.only)
    REVIEW.mkdir(parents=True, exist_ok=True)
    q = queue_entries(clips)
    write_atomic(REVIEW / "queue.json", json.dumps({"clips": q}, indent=1) + "\n")
    print(f"queue: {len(q)} clips -> {REVIEW / 'queue.json'}")
    for m in MISSING:
        print(m, file=sys.stderr)
    return 1 if MISSING else 0


if __name__ == "__main__":
    sys.exit(main())
