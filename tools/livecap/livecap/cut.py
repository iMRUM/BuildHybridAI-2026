"""Cuts short clips from closed raw segments: one at a random time per segment (periodic, mostly negatives) and up
to MAX_SCENE more at big scene changes (events, which bring the positives). Writes <clip_id>.mp4 (+ .mp3 for
streams with audio) and a <clip_id>.json sidecar into ~/hearthguard-live/clips, then marks the segment cut.
Run: python3 -m livecap.cut   (unit hearthguard-live-cut)
"""
import hashlib
import json
import random
import re
import subprocess
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import common

UNIT = "cut"
CLIP_S = 8
AUDIO_S = 6
MAX_SCENE = 3
SCENE_GAP_S = 60
PERIODIC_GAP_S = 30
DAILY_CAP = 250
SCENE_THRESHOLD = 0.3


def closed_segments(raw_dir: Path) -> list[Path]:
    segs = sorted(raw_dir.glob("*.mkv"))
    return [s for s in segs[:-1] if not s.with_suffix(".mkv.cut").exists()]


def pick_times(seg_len: float, scene_times: list[float], seed: str, max_scene: int) -> list[tuple[float, str]]:
    last = seg_len - CLIP_S
    if last < 0:
        return []
    rng = random.Random(seed)
    periodic = round(rng.uniform(0, last), 2)
    picks = [(periodic, "periodic")]
    chosen: list[float] = []
    for t in sorted(scene_times):
        t = min(max(t - 1, 0), last)  # start just before the change
        if abs(t - periodic) < PERIODIC_GAP_S or any(abs(t - c) < SCENE_GAP_S for c in chosen):
            continue
        chosen.append(t)
        if len(chosen) == max_scene:
            break
    return picks + [(t, "scene") for t in chosen]


def parse_scene_times(stderr: str) -> list[float]:
    return [float(m) for m in re.findall(r"pts_time:([0-9.]+)", stderr)]


def scene_times(seg: Path, threshold: float = SCENE_THRESHOLD) -> list[float]:
    out = subprocess.run(["ffmpeg", "-hide_banner", "-skip_frame", "nokey", "-i", str(seg), "-an", "-vf",
                          f"select='gt(scene,{threshold})',showinfo", "-f", "null", "-"],
                         capture_output=True, text=True, timeout=600)
    return parse_scene_times(out.stderr)


def duration(seg: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(seg)],
                         capture_output=True, text=True, timeout=60)
    try:
        return float(out.stdout.strip())
    except ValueError:
        return 0.0


def seg_start(seg: Path) -> datetime:
    return datetime.strptime(seg.stem, "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc)


def visual_cmd(seg: Path, t: float, out: Path) -> list[str]:
    return ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{t:.2f}", "-i", str(seg), "-t", str(CLIP_S),
            "-an", "-vf", "scale='if(gt(iw,ih),min(640,iw),-2)':'if(gt(iw,ih),-2,min(640,ih))'",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
            str(out)]


def audio_cmd(seg: Path, t: float, out: Path) -> list[str]:
    return ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{t:.2f}", "-i", str(seg), "-t", str(AUDIO_S),
            "-vn", "-ac", "1", "-b:a", "64k", str(out)]


def count_today(clips: Path, stream_id: str, day: str) -> int:
    return sum(1 for _ in clips.glob(f"{stream_id}-{day}T*.json"))


def cut_segment(stream: dict, seg: Path, clips: Path) -> int:
    length = duration(seg)
    start = seg_start(seg)
    seed = hashlib.sha1(f"{stream['id']}/{seg.name}".encode()).hexdigest()
    picks = pick_times(length, scene_times(seg) if length > CLIP_S else [], seed, MAX_SCENE)
    made = 0
    for t, reason in picks:
        at = start + timedelta(seconds=t)
        if count_today(clips, stream["id"], at.strftime("%Y%m%d")) >= DAILY_CAP:
            break
        cid = f"{stream['id']}-{at:%Y%m%dT%H%M%S}"
        files = {"visual": f"{cid}.mp4"}
        ok = subprocess.run(visual_cmd(seg, t, clips / files["visual"]), timeout=300).returncode == 0
        if ok and stream["audio"]:
            files["audio"] = f"{cid}.mp3"
            ok = subprocess.run(audio_cmd(seg, t, clips / files["audio"]), timeout=120).returncode == 0
        if not ok:
            common.log(UNIT, f"{cid}: ffmpeg failed")
            continue
        side = {"id": cid, "stream": stream["id"], "room": stream["room"], "captured_utc": at.isoformat(),
                "reason": reason, "rules": stream["rules"], "license": stream["license"], "people": stream["people"],
                "files": files}
        (clips / f"{cid}.json").write_text(json.dumps(side, indent=1))
        made += 1
    seg.with_suffix(".mkv.cut").write_text("")
    return made


def main() -> None:
    root = common.home()
    app = root / "app"
    streams = common.load_streams(app / "streams.json", app / "custom-rules.json")
    clips = root / "clips"
    clips.mkdir(parents=True, exist_ok=True)
    while True:
        if common.past_stop():
            common.log(UNIT, "cutoff reached: stopping")
            return
        busy = False
        for s in streams:
            raw = root / "raw" / s["id"]
            if not raw.is_dir():
                continue
            for seg in closed_segments(raw):
                if common.past_stop():
                    break
                busy = True
                try:
                    n = cut_segment(s, seg, clips)
                    common.log(UNIT, f"{s['id']}/{seg.name}: {n} clips")
                except Exception as e:
                    common.log(UNIT, f"{s['id']}/{seg.name}: {e}")
                    seg.with_suffix(".mkv.cut").write_text("")
        if not busy:
            time.sleep(30)


if __name__ == "__main__":
    main()
