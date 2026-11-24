"""Archived, freely licensed videos from Wikimedia Commons (public domain, CC0, CC BY, CC BY-SA; many are NPS, USGS
and FWS uploads) cut into clips beside the live ones, so the labeller starts on them at once.

Per rule it searches Commons for videos, reads each file's license from the API, downloads one file at a time with
curl (Wikimedia answers 429 to bursts and to some HTTP clients; we back off and stay polite), cuts up to
MAX_PER_FILE 8 s clips from it and deletes it. Each clip gets the usual sidecar in ~/hearthguard-live/clips; files
with an unknown or non-free license, or over MAX_BYTES, are skipped.
Run: python3 -m livecap.archive   (unit hearthguard-live-archive)
"""
import json
import os
import re
import subprocess
import threading
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from html import unescape
from pathlib import Path

from . import common, cut

UNIT = "archive"
API = "https://commons.wikimedia.org/w/api.php"
UA = "HearthguardEval/0.1 (hackathon evaluation tool; low request rate)"
MAX_PER_FILE = 4
PER_QUERY = int(os.environ.get("LIVECAP_ARCHIVE_PER_QUERY", "120"))
WORKERS = int(os.environ.get("LIVECAP_ARCHIVE_WORKERS", "3"))
MIN_S, MAX_S = 3, 3600
MAX_BYTES = 200_000_000
DL_GAP_S = 2.0
_dl_lock = threading.Lock()
EXTRA_RULES = ["night-scene", "snow-or-rain"]  # cheap negatives (and some positives) on every clip

# rule -> (room shown to the app, Commons searches)
QUERIES = {
    "bird-on-nest": ("Bird nest", ["bird nest", "eagle nest", "osprey nest", "stork nest", "nest cam"]),
    "animal-at-waterhole": ("Waterhole", ["waterhole", "watering hole animals", "elephants drinking", "animals drinking water"]),
    "bees-at-hive": ("Beehive", ["bees hive", "beehive entrance", "honey bees"]),
    "people-on-beach": ("Beach", ["beach", "beach waves", "seashore"]),
    "boat-in-view": ("Harbour", ["boat harbor", "ship sea", "boats river", "ferry"]),
    "bird-at-feeder": ("Bird feeder", ["bird feeder", "birds feeding"]),
    "bear-in-river": ("River", ["bear river", "brown bear salmon", "grizzly bear", "black bear"]),
    "snow-or-rain": ("Outdoors", ["snowfall", "snowing", "rain falling", "heavy rain"]),
    "night-scene": ("Outdoors", ["trail camera night", "night infrared camera", "camera trap"]),
    "birdsong": ("Garden", ["birdsong", "bird singing", "bird call"]),
}
PEOPLE_RULES = {"people-on-beach", "boat-in-view"}


def license_kind(short: str) -> str | None:
    s = (short or "").strip().lower()
    if s.startswith("public domain") or s.startswith("pd") or s == "no restrictions":
        return "public-domain"
    if s.startswith("cc0"):
        return "cc0"
    if re.match(r"cc[ -]by[ -]sa\b", s):
        return "cc-by-sa"
    if re.match(r"cc[ -]by \d|cc[ -]by$", s):
        return "cc-by"
    return None  # NC, ND, GFDL-only, unknown: skipped


def plain(html: str) -> str:
    return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", "", html or ""))).strip()[:200]


def clip_times(dur: float, n_max: int = MAX_PER_FILE) -> list[float]:
    """Evenly spread start times, avoiding the first and last seconds (titles, fades)."""
    if dur < MIN_S:
        return []
    length = min(cut.CLIP_S, dur)
    n = max(1, min(n_max, int(dur // 30)))
    lo, hi = min(2.0, max(dur - length, 0)), max(dur - length - 2, 0)
    if n == 1 or hi <= lo:
        return [round(lo if hi <= lo else (lo + hi) / 2, 2)]
    return [round(lo + i * (hi - lo) / (n - 1), 2) for i in range(n)]


def file_entry(page: dict, rule: str) -> dict | None:
    ii = (page.get("imageinfo") or [{}])[0]
    if ii.get("mediatype") != "VIDEO":
        return None
    dur = float(ii.get("duration") or 0)
    if not MIN_S <= dur <= MAX_S:
        return None
    meta = ii.get("extmetadata") or {}
    short = (meta.get("LicenseShortName") or {}).get("value", "")
    kind = license_kind(short)
    if not kind:
        return None
    title = page["title"]
    desc = ii.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}"
    return {"pageid": page["pageid"], "title": title, "url": ii["url"].split("?")[0], "duration": dur, "rule": rule,
            "bytes": int(ii.get("size") or 0),
            "license": {"kind": kind, "source": desc,
                        "attribution": plain((meta.get("Artist") or {}).get("value", "")) or "Wikimedia Commons contributor",
                        "checked": f"Wikimedia Commons file page, license {short} ({time.strftime('%Y-%m-%d')})"}}


def api(params: dict) -> dict:
    q = urllib.parse.urlencode({"format": "json", **params})
    req = urllib.request.Request(f"{API}?{q}", headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def search(rule: str, terms: str, limit: int = PER_QUERY) -> list[dict]:
    out, offset = [], 0
    while len(out) < limit and offset is not None:
        d = api({"action": "query", "generator": "search", "gsrnamespace": 6, "gsrlimit": 50, "gsroffset": offset,
                 "gsrsearch": f"filetype:video {terms}", "prop": "imageinfo",
                 "iiprop": "url|size|mediatype|extmetadata", "iiextmetadatafilter": "LicenseShortName|Artist"})
        for p in (d.get("query") or {}).get("pages", {}).values():
            e = file_entry(p, rule)
            if e:
                out.append(e)
        offset = (d.get("continue") or {}).get("gsroffset")
        time.sleep(1)
    return out[:limit]


def has_audio(path: Path) -> bool:
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index",
                          "-of", "csv=p=0", str(path)], capture_output=True, text=True, timeout=120)
    return bool(out.stdout.strip())


def transcodes(url: str) -> list[str]:
    """Commons' own small transcodes first (a 20 MB original is ~1.5 MB at 480p and decodes fast on the Pi)."""
    if "/wikipedia/commons/" not in url or "/transcoded/" in url:
        return [url]
    base = url.replace("/wikipedia/commons/", "/wikipedia/commons/transcoded/", 1)
    name = url.rsplit("/", 1)[1]
    return [f"{base}/{name}.{q}" for q in ("480p.vp9.webm", "360p.vp9.webm", "480p.webm", "360p.webm")]


def download(url: str, dst: Path, tries: int = 5, quiet: bool = False) -> bool:
    """One download at a time across workers; curl because Wikimedia rejects some other clients outright."""
    for i in range(tries):
        with _dl_lock:
            r = subprocess.run(["curl", "-s", "-L", "-A", UA, "--max-time", "600", "-o", str(dst), "-w", "%{http_code}",
                                url], capture_output=True, text=True, timeout=660)
            time.sleep(DL_GAP_S)
        code = r.stdout.strip()
        if code == "200":
            return True
        dst.unlink(missing_ok=True)
        if code != "429" and not code.startswith("5"):
            if not quiet:
                common.log(UNIT, f"download {code}: {url}")
            return False
        time.sleep(min(30 * 2 ** i, 600))
    common.log(UNIT, f"download gave up after {tries} tries: {url}")
    return False


def rules_for(rule: str, audio: bool) -> list[str]:
    rules = [rule] + [r for r in EXTRA_RULES if r != rule]
    if audio and "birdsong" not in rules:
        rules.append("birdsong")
    return rules


def sidecar(e: dict, t: float, files: dict, audio: bool) -> dict:
    room = QUERIES[e["rule"]][0]
    cid = clip_id(e, t)
    return {"id": cid, "stream": f"commons-{e['rule']}", "room": room, "captured_utc": common.now().isoformat(),
            "reason": "archive", "rules": rules_for(e["rule"], audio), "license": e["license"],
            "people": e["rule"] in PEOPLE_RULES, "files": files,
            "archive": {"title": e["title"], "url": e["url"], "start_s": t, "duration_s": e["duration"]}}


def clip_id(e: dict, t: float) -> str:
    return f"commons-{e['rule']}-{e['pageid']}-{int(t):05d}"


def cut_file(e: dict, clips: Path, tmp_dir: Path) -> int:
    times = [t for t in clip_times(e["duration"]) if not (clips / f"{clip_id(e, t)}.json").exists()]
    if not times or common.past_stop():
        return 0
    src = tmp_dir / f"{e['pageid']}.webm"
    got = next((u for u in transcodes(e["url"]) if download(u, src, quiet=True)), None)
    if not got and e.get("bytes", 0) <= MAX_BYTES and download(e["url"], tmp_dir / f"{e['pageid']}{Path(e['url']).suffix.lower()}"):
        src, got = tmp_dir / f"{e['pageid']}{Path(e['url']).suffix.lower()}", e["url"]
    if not got:
        return 0
    try:
        audio = has_audio(src)
        made = 0
        for t in times:
            if common.past_stop() or common.disk_low(clips):
                break
            cid = clip_id(e, t)
            files = {"visual": f"{cid}.mp4"}
            ok = subprocess.run(cut.visual_cmd(src, t, clips / files["visual"]), capture_output=True,
                                timeout=300).returncode == 0
            if ok and audio:
                files["audio"] = f"{cid}.mp3"
                if subprocess.run(cut.audio_cmd(src, t, clips / files["audio"]), capture_output=True,
                                  timeout=300).returncode != 0:
                    files.pop("audio")
            if not ok:
                common.log(UNIT, f"{cid}: ffmpeg failed")
                continue
            tmp = clips / f".tmp-{cid}.json"
            tmp.write_text(json.dumps(sidecar(e, t, files, "audio" in files), indent=1))
            os.replace(tmp, clips / f"{cid}.json")  # the labeller never sees a half-written sidecar
            made += 1
        return made
    finally:
        src.unlink(missing_ok=True)


def main() -> None:
    root = common.home()
    clips = root / "clips"
    clips.mkdir(parents=True, exist_ok=True)
    tmp_dir = root / "archive-tmp"
    tmp_dir.mkdir(exist_ok=True)
    seen_path = root / "archive-seen.txt"
    seen = set(seen_path.read_text().split("\n")) if seen_path.exists() else set()
    # Round robin over rules, one query at a time, so every rule gets clips early.
    plan = [(rule, q) for i in range(max(len(v[1]) for v in QUERIES.values()))
            for rule, v in QUERIES.items() if i < len(v[1]) for q in [v[1][i]]]
    with ThreadPoolExecutor(WORKERS) as ex:
        for rule, q in plan:
            if common.past_stop() or common.disk_low(clips):
                break
            try:
                found = [e for e in search(rule, q) if e["title"] not in seen]
            except Exception as e:
                common.log(UNIT, f"search {q!r}: {e}")
                continue
            for e in found:
                seen.add(e["title"])  # one rule per file: the first query that finds it
            common.log(UNIT, f"{rule} / {q!r}: {len(found)} new files")

            def work(e):
                try:
                    return cut_file(e, clips, tmp_dir)
                except Exception as err:  # one bad file must not stop the run
                    common.log(UNIT, f"{e['title']}: {err}")
                    return 0
            made = sum(ex.map(work, found))
            with seen_path.open("a") as f:
                f.write("".join(e["title"] + "\n" for e in found))
            common.log(UNIT, f"{rule} / {q!r}: {made} clips")
    common.log(UNIT, "all queries done or cutoff reached")


if __name__ == "__main__":
    main()
