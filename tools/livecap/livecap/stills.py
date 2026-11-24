"""Public-domain live still cameras (NPS air-quality cams, USGS Hawaiian Volcano Observatory cams, NOAA NDBC buoy
cams: US Government works) polled for new images. Each new image becomes a short still clip with the usual sidecar
in ~/hearthguard-live/clips, so the labeller takes it at once. No YouTube, no third-party extraction.
Run: python3 -m livecap.stills   (unit hearthguard-live-stills)
"""
import hashlib
import json
import os
import subprocess
import time
from pathlib import Path

from . import common, cut

UNIT = "stills"
UA = "HearthguardEval/0.1 (hackathon evaluation tool; low request rate)"
POLL_S = int(os.environ.get("LIVECAP_STILLS_POLL_S", "120"))
MIN_BYTES = 15_000  # placeholder / "no image" pages are smaller
DAILY_CAP = 200

NPS = "https://www.nps.gov/featurecontent/ard/webcams/images/{}large.jpg"
HVO = "https://volcanoes.usgs.gov/observatories/hvo/cams/{}/images/M.jpg"
NDBC = "https://www.ndbc.noaa.gov/buoycam.php?station={}"
WEATHER = ["night-scene", "snow-or-rain"]


def _lic(source: str, who: str, policy: str) -> dict:
    return {"kind": "public-domain", "source": source, "attribution": who,
            "checked": f"{policy}: works of the US Government are public domain (2026-11-23)"}


def cams() -> list[dict]:
    out = []
    for park in ["yose", "grca", "acad", "shen", "grsm", "mora", "olym", "dena", "seki", "jotr", "bibe"]:
        out.append({"id": f"nps-{park}", "url": NPS.format(park), "room": "Mountain", "rules": WEATHER,
                    "license": _lic(NPS.format(park), "National Park Service", "https://www.nps.gov/aboutus/disclaimer.htm")})
    for cam in ["K2cam", "KWcam", "F1cam", "B1cam", "HMcam", "MUcam", "S1cam", "V1cam"]:
        out.append({"id": f"hvo-{cam.lower()}", "url": HVO.format(cam), "room": "Volcano crater", "rules": WEATHER,
                    "license": _lic(HVO.format(cam), "U.S. Geological Survey",
                                    "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits")})
    for st in ["41009", "41010", "42001", "44013", "46026", "46086", "51101", "41002"]:
        out.append({"id": f"ndbc-{st}", "url": NDBC.format(st), "room": "Ocean", "rules": ["boat-in-view"] + WEATHER,
                    "license": _lic(NDBC.format(st), "NOAA National Data Buoy Center", "https://www.weather.gov/disclaimer")})
    return out


def fetch(url: str, dst: Path) -> bool:
    r = subprocess.run(["curl", "-s", "-L", "-A", UA, "--max-time", "60", "-o", str(dst), "-w", "%{http_code}", url],
                       capture_output=True, text=True, timeout=90)
    return r.stdout.strip() == "200" and dst.exists() and dst.stat().st_size >= MIN_BYTES


def still_cmd(img: Path, out: Path) -> list[str]:
    return ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-loop", "1", "-i", str(img), "-t", str(cut.CLIP_S),
            "-r", "2", "-vf", "scale='if(gt(iw,ih),min(640,iw),-2)':'if(gt(iw,ih),-2,min(640,ih))'",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
            str(out)]


def sidecar(cam: dict, cid: str, at) -> dict:
    return {"id": cid, "stream": cam["id"], "room": cam["room"], "captured_utc": at.isoformat(), "reason": "still",
            "rules": cam["rules"], "license": cam["license"], "people": False, "files": {"visual": f"{cid}.mp4"},
            "still": {"url": cam["url"]}}


def poll_once(cam: dict, clips: Path, tmp: Path, last: dict) -> bool:
    img = tmp / f"{cam['id']}.jpg"
    if not fetch(cam["url"], img):
        return False
    h = hashlib.sha1(img.read_bytes()).hexdigest()
    if last.get(cam["id"]) == h:
        return False
    last[cam["id"]] = h
    at = common.now()
    if sum(1 for _ in clips.glob(f"{cam['id']}-{at:%Y%m%d}T*.json")) >= DAILY_CAP:
        return False
    cid = f"{cam['id']}-{at:%Y%m%dT%H%M%S}"
    if subprocess.run(still_cmd(img, clips / f"{cid}.mp4"), capture_output=True, timeout=120).returncode:
        common.log(UNIT, f"{cid}: ffmpeg failed")
        return False
    t = clips / f".tmp-{cid}.json"
    t.write_text(json.dumps(sidecar(cam, cid, at), indent=1))
    os.replace(t, clips / f"{cid}.json")
    return True


def main() -> None:
    root = common.home()
    clips, tmp = root / "clips", root / "stills-tmp"
    clips.mkdir(parents=True, exist_ok=True)
    tmp.mkdir(exist_ok=True)
    state = root / "stills-last.json"
    last = json.loads(state.read_text()) if state.exists() else {}
    all_cams = cams()
    common.log(UNIT, f"{len(all_cams)} still cams; cutoff {common.STOP_AT.isoformat()}")
    while not common.past_stop() and not common.disk_low(clips):
        t0 = time.time()
        made = 0
        for cam in all_cams:
            try:
                made += poll_once(cam, clips, tmp, last)
            except Exception as e:  # one dead camera must never stop the others
                common.log(UNIT, f"{cam['id']}: {e}")
        state.write_text(json.dumps(last))
        common.log(UNIT, f"{made} new stills")
        time.sleep(max(POLL_S - (time.time() - t0), 10))
    common.log(UNIT, "cutoff or disk floor reached: stopping")


if __name__ == "__main__":
    main()
