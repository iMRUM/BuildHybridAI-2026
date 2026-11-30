#!/usr/bin/env python3
"""P132: report one- and two-frame glitches in a rendered video (no changes). Usage: scan.py <video.mp4>"""
import subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from deglitch import small, diff, FS

p = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-i", sys.argv[1], "-f", "rawvideo", "-pix_fmt", "yuv420p", "-"],
                     stdout=subprocess.PIPE)
sm = []
while True:
    b = p.stdout.read(FS)
    if len(b) < FS:
        break
    sm.append(small(b))
hits = []
for i in range(1, len(sm) - 2):
    dp, dn, pn = diff(sm[i], sm[i - 1]), diff(sm[i], sm[i + 1]), diff(sm[i - 1], sm[i + 1])
    if min(dp, dn) > 3.0 and pn < 0.35 * min(dp, dn):
        hits.append(("1f", round(i / 30, 2)))
    dp, dn, pn = diff(sm[i], sm[i - 1]), diff(sm[i + 1], sm[i + 2]), diff(sm[i - 1], sm[i + 2])
    if min(dp, dn) > 3.0 and pn < 0.35 * min(dp, dn):
        hits.append(("2f", round(i / 30, 2)))
print(f"frames {len(sm)} glitches {len(hits)} {hits}")
