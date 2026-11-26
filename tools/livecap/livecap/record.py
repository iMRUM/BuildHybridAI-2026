"""Records every stream in streams.json at once into rolling 5-minute segments (stream copy, no re-encode).

One thread per stream: resolve the live URL with yt-dlp, run ffmpeg, and on any exit re-resolve after a backoff
(live HLS URLs expire). Stops everything at the cutoff or the disk floor. Raw media never leaves the Pi.
Run: python3 -m livecap.record   (unit hearthguard-live-rec)
"""
import subprocess
import threading
import time
from pathlib import Path

from . import common

UNIT = "rec"
SEGMENT_S = 300
VIDEO_FMT = "bestvideo[height<=360][height>=240]/bestvideo[height<=480]"
AUDIO_FMT = "worstaudio"
KEEP_CUT_S = 1800      # cut segments are deleted 30 min after they were written
KEEP_ANY_S = 7200      # anything older than 2 h goes, cut or not


def ffmpeg_cmd(video_url: str, audio_url: str | None, out_dir: Path) -> list[str]:
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-rw_timeout", "30000000", "-i", video_url]
    if audio_url:
        cmd += ["-rw_timeout", "30000000", "-i", audio_url, "-map", "0:v:0", "-map", "1:a:0"]
    else:
        cmd += ["-map", "0:v:0"]
    return cmd + ["-c", "copy", "-f", "segment", "-segment_time", str(SEGMENT_S), "-strftime", "1",
                  "-reset_timestamps", "1", str(out_dir / "%Y%m%dT%H%M%S.mkv")]


def backoff(failures: int) -> float:
    return min(10 * 2 ** failures, 300)


def prune(raw_dir: Path, now: float) -> list[Path]:
    gone = []
    for seg in sorted(raw_dir.glob("*.mkv")):
        age = now - seg.stat().st_mtime
        marker = seg.with_suffix(".mkv.cut")
        if (marker.exists() and age > KEEP_CUT_S) or age > KEEP_ANY_S:
            seg.unlink(missing_ok=True)
            marker.unlink(missing_ok=True)
            gone.append(seg)
    return gone


def stalled(out_dir: Path, now: float, started: float, max_age: float = 600) -> bool:
    """ffmpeg is running but has written nothing for max_age seconds (its newest segment stopped growing)."""
    if now - started < max_age:
        return False
    newest = max((p.stat().st_mtime for p in out_dir.glob("*.mkv")), default=0.0)
    return now - max(newest, started) >= max_age


def resolve(ytdlp: str, url: str, fmt: str) -> str:
    out = subprocess.run([ytdlp, "-g", "-f", fmt, url], capture_output=True, text=True, timeout=90)
    lines = [l for l in out.stdout.splitlines() if l.startswith("http")]
    if out.returncode or not lines:
        raise RuntimeError((out.stderr.strip().splitlines() or ["no URL"])[-1])
    return lines[0]


def should_stop(raw_root: Path) -> bool:
    return common.past_stop() or common.disk_low(raw_root)


def run_stream(stream: dict, raw_root: Path, ytdlp: str, stop: threading.Event) -> None:
    out_dir = raw_root / stream["id"]
    out_dir.mkdir(parents=True, exist_ok=True)
    failures = 0
    while not stop.is_set():
        started = time.time()
        try:
            v = resolve(ytdlp, stream["url"], VIDEO_FMT)
            a = resolve(ytdlp, stream["url"], AUDIO_FMT) if stream["audio"] else None
            if stop.is_set() or common.past_stop():
                return
            # stderr to a file: a pipe nobody reads fills up and blocks ffmpeg on a long run.
            with (raw_root / f"{stream['id']}.ffmpeg.log").open("a") as errlog:
                proc = subprocess.Popen(ffmpeg_cmd(v, a, out_dir), stdin=subprocess.DEVNULL,
                                        stdout=subprocess.DEVNULL, stderr=errlog)
                common.log(UNIT, f"{stream['id']}: recording")
                while proc.poll() is None and not stop.wait(15):
                    if stalled(out_dir, time.time(), started):
                        common.log(UNIT, f"{stream['id']}: no new data for 10 min: restarting ffmpeg")
                        proc.terminate()
                        proc.wait(30)
                        break
                if proc.poll() is None:
                    proc.terminate()
                    proc.wait(30)
                    return
            common.log(UNIT, f"{stream['id']}: ffmpeg exited {proc.returncode}")
        except Exception as e:  # a dead or unresolvable stream must never stop the others
            common.log(UNIT, f"{stream['id']}: {e}")
        failures = 0 if time.time() - started > 600 else failures + 1
        stop.wait(backoff(failures))


def main() -> None:
    root = common.home()
    app = root / "app"
    streams = common.load_streams(app / "streams.json", app / "custom-rules.json")
    raw_root = root / "raw"
    raw_root.mkdir(parents=True, exist_ok=True)
    ytdlp = str(root / "bin" / "yt-dlp")
    stop = threading.Event()
    threads = [threading.Thread(target=run_stream, args=(s, raw_root, ytdlp, stop), daemon=True) for s in streams]
    for t in threads:
        t.start()
        time.sleep(2)  # stagger yt-dlp calls
    common.log(UNIT, f"{len(threads)} streams started; cutoff {common.STOP_AT.isoformat()}")
    while not should_stop(raw_root):
        for d in raw_root.iterdir():
            if d.is_dir():
                prune(d, time.time())
        time.sleep(60)
    common.log(UNIT, "cutoff or disk floor reached: stopping all recordings")
    stop.set()
    for t in threads:
        t.join(60)


if __name__ == "__main__":
    main()
