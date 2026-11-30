#!/usr/bin/env python3
"""P132: remove one-frame glitches from screen-recorded segments.

A glitch frame differs a lot from both neighbours while the neighbours match each other
(a stream hiccup or the blurred frame at each loop of the duck clip). It is replaced by
the previous frame. Usage: python3 video/p132/deglitch.py <seg.mp4> [...]  (in place)
"""
import subprocess, sys, shutil
import numpy as np

W, H = 1920, 1080
FS = W * H * 3 // 2  # yuv420p


def small(f: bytes) -> np.ndarray:
    y = np.frombuffer(f, np.uint8, W * H).reshape(H, W)
    return y[::8, ::8].astype(np.int16)


def diff(a, b) -> float:
    """Worst of an 8x8 grid of regions, so a glitch in one camera tile still counts."""
    d = np.abs(a - b)
    h, w = d.shape[0] // 8 * 8, d.shape[1] // 8 * 8
    cells = d[:h, :w].reshape(8, h // 8, 8, w // 8).mean(axis=(1, 3))
    return float(cells.max())


def run(path: str) -> int:
    dec = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"],
                           stdout=subprocess.PIPE)
    frames = []
    while True:
        b = dec.stdout.read(FS)
        if len(b) < FS:
            break
        frames.append(b)
    dec.wait()
    sm = [small(f) for f in frames]
    fixed = 0
    for i in range(1, len(frames) - 1):
        dp, dn, pn = diff(sm[i], sm[i - 1]), diff(sm[i], sm[i + 1]), diff(sm[i - 1], sm[i + 1])
        if min(dp, dn) > 3.0 and pn < 0.35 * min(dp, dn):
            frames[i] = frames[i - 1]
            sm[i] = sm[i - 1]
            fixed += 1
    for i in range(1, len(frames) - 2):  # two-frame glitches: i and i+1 odd, i-1 matches i+2
        dp, dn, pn = diff(sm[i], sm[i - 1]), diff(sm[i + 1], sm[i + 2]), diff(sm[i - 1], sm[i + 2])
        if min(dp, dn) > 3.0 and pn < 0.35 * min(dp, dn):
            frames[i] = frames[i + 1] = frames[i - 1]
            sm[i] = sm[i + 1] = sm[i - 1]
            fixed += 2
    if fixed:
        tmp = path + ".tmp.mp4"
        has_audio = bool(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index",
                                         "-of", "csv=p=0", path], capture_output=True, text=True).stdout.strip())
        cmd = ["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "yuv420p", "-s", f"{W}x{H}", "-r", "30",
               "-i", "-"]
        cmd += ["-i", path, "-map", "0:v", "-map", "1:a", "-c:a", "copy"] if has_audio else []
        cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", tmp]
        enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        for f in frames:
            enc.stdin.write(f)
        enc.stdin.close()
        if enc.wait() != 0:
            raise RuntimeError(f"encode failed: {path}")
        shutil.move(tmp, path)
    print(f"{path}: {fixed} glitch frames replaced of {len(frames)}")
    return fixed


if __name__ == "__main__":
    for p in sys.argv[1:]:
        run(p)
