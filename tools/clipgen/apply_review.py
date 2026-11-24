#!/usr/bin/env python3
"""Moves owner-reviewed generated clips into the harness manifest and licence list (P45).

  python3 tools/clipgen/apply_review.py [--write] [--date YYYY-MM-DD]

Reads tools/clipgen/review/{queue,review}.json and prompts.json. Only clips with a "keep" verdict given for
their current labels enter tools/harness/clips/manifest.json; at most one kept variant per still scene, so
near-duplicates do not inflate the counts. A generated clip that is no longer kept leaves the manifest. Also
applies CROSS_LABELS to existing clips (never a fire rule false on a fire clip: both fire rules share one
question, so a correct "fire" would score as a false positive) and rewrites the "Generated (P45)" section of
tools/harness/clips/LICENSES.md. Idempotent. Without --write it prints the report and per-rule counts only.
"""
import argparse, copy, json, re, sys
from collections import Counter
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLIPS = HERE.parent / "harness" / "clips"
PREFIX = "tools/harness/clips/"
FIRE = ("unattended-fire", "fire-attended")
VEO = "veo-3.1-fast-generate-001"
MODELS = {"video": VEO, "audio": VEO, "still": "gemini-2.5-flash-image", "tts": "gemini-3.1-flash-tts-preview"}
SECTION = "## Generated (P45)"
DEFAULT_FRAMES = {"startSec": 2, "count": 4, "spacingMs": 1200}

# Meaningful extra labels on existing clips (spec table): fire-free scenes are negatives for both fire rules,
# and an adult sitting upright beside a fire is a person-fallen negative.
CROSS_LABELS = {
    "tree-before": {"unattended-fire": False, "fire-attended": False},
    "led-candle-1": {"unattended-fire": False, "fire-attended": False},
    "led-candle-2": {"unattended-fire": False, "fire-attended": False},
    "empty-room-lights": {"unattended-fire": False, "fire-attended": False},
    "red-kettle": {"unattended-fire": False, "fire-attended": False},
    "tea-steam": {"unattended-fire": False, "fire-attended": False},
    "stove-cooktop-off": {"unattended-fire": False, "fire-attended": False},
    "stove-kitchen-empty": {"unattended-fire": False, "fire-attended": False},
    "stove-electric-off": {"unattended-fire": False, "fire-attended": False},
    "stove-range-cold": {"unattended-fire": False, "fire-attended": False},
    "gen-fire-attended": {"person-fallen": False},
    "gen-fire-attended-b": {"person-fallen": False},
}


# Kept clips taken back out on purpose (the owner's Keep stays in review.json as given). Veo smoke alarms without
# the T3 cadence that P47's alarmStress test requires of every smoke-alarm positive; owner chose (2026-11-22) to
# replace them with the derived gen-p45-smoke-r2-* variants of a real T3 alarm.
NO_T3 = "Veo alarm without a T3 cadence; replaced by the derived gen-p45-smoke-r2-* variants"
RETIRED = {
    "gen-p45-smoke-tv": NO_T3,
    "gen-p45-smoke-faint": NO_T3,
    "gen-p45-smoke-two": NO_T3,
    "gen-p45-smoke-chirp-loud": NO_T3,
    "gen-p45-smoke-kitchen-far": NO_T3,
    "gen-p45-smoke-door": "Veo alarm that loses its T3 cadence under the alarmStress variants; replaced as above",
}


def kind_of(p: dict) -> str:
    return "derived" if "derive" in p else p.get("kind", "video")


def scene(prompt: str) -> str:
    """The prompt without its camera boilerplate, cut to one short line."""
    parts = [s for s in re.split(r"(?<=\.)\s+", prompt) if "security camera" not in s and "unbranded" not in s
             and "no camera movement" not in s and "camera's own microphone" not in s and "no music" not in s]
    text = " ".join(parts).strip() or prompt
    return text if len(text) <= 90 else text[:87].rstrip() + "..."


def merge_cross(labels: dict, extra: dict) -> dict:
    out = dict(labels)
    has_fire = any(labels.get(r) for r in FIRE)
    for k, v in extra.items():
        if k in FIRE and has_fire and not v:
            continue
        out.setdefault(k, v)
    return out


def licence_row(e: dict, p: dict, prompts: dict, day: str) -> str:
    k = kind_of(p)
    name = p["name"]
    if k == "derived":
        d = p["derive"]
        if "from" in d:
            src = f"derived from `audio/gen-{d['from']}.mp3`"
            lic = f"synthetic test audio, generated with Vertex AI {MODELS[kind_of(prompts[d['from']])]} on {day}"
        else:
            rel = d["fromFile"].replace(PREFIX, "")
            src, lic = f"derived from `{rel}`", f"as `{rel}` (see its row)"
        changes = f"volume {d.get('volume', 1)} + pink noise {d.get('noise', 0)}" + (f", {d['filter']}" if d.get("filter") else "") + ", mono"
        return f"| `{e['file']}` | {scene(prompts[d['from']]['prompt']) if 'from' in d else name} (far/noisy variant) | Hearthguard (generated) | {src} | {lic} | {changes} |"
    what = {"video": "≤640 px, 15 fps, ≤8 s, no audio", "still": "≤640 px JPEG", "audio": "soundtrack only, 6 s, mono",
            "tts": f"voice {p.get('voice', '')}, mono"}[k]
    media = "audio" if k in ("audio", "tts") else "footage"
    return (f"| `{e['file']}` | {scene(p['prompt'])} | Hearthguard (generated) | `tools/clipgen/prompts.json` (`{name}`) | "
            f"synthetic test {media}, generated with Vertex AI {MODELS[k]} on {day} | {what} |")


P53_SECTION = "## Generated (P53)"
P53_CAP = {True: 25, False: 35}  # most positives / negatives per custom rule in the scored set
TABLE = "| File | Title | Author | Source | Licence | Changes |\n|---|---|---|---|---|---|\n"


def _verdict(review: dict, e: dict):
    """The verdict given for the entry's current labels, or None."""
    r = review.get(e["id"])
    return r["verdict"] if r and r.get("labels") == e["labels"] else None


def _entry(e: dict, p: dict) -> dict:
    k = kind_of(p)
    model = f"derived from {p['derive'].get('from') or Path(p['derive']['fromFile']).name}" if k == "derived" else MODELS[k]
    entry = {"id": e["id"], "file": PREFIX + e["file"], "modality": "audio" if e["kind"] == "audio" else "visual",
             "labels": e["labels"], "room": e.get("room") or "Room"}
    if "unattended" in e:
        entry["unattended"] = e["unattended"]
    if e["kind"] == "video":
        entry["frames"] = e.get("frames") or DEFAULT_FRAMES
    entry["note"] = f"synthetic ({model}): {scene(e['prompt'])}"
    return entry


def apply(queue: list, review: dict, manifest: dict, prompts: dict, day: str, cross: dict, retired=None):
    """P45 entries enter only with a Keep. P53 entries (`p53`) enter with a Keep, or unsampled with no verdict
    (trusted: the owner checks a sample, and a sampled clip needs its Keep), never with Wrong or Unusable, at most
    P53_CAP per rule and label, reviewed ones first. A kept entry in `retired` (default RETIRED) stays out."""
    retired = RETIRED if retired is None else retired
    m = copy.deepcopy(manifest)
    queued = {e["id"] for e in queue}
    m["clips"] = [c for c in m["clips"] if c["id"] not in queued]
    for c in m["clips"]:
        if c["id"] in cross:
            c["labels"] = merge_cross(c["labels"], cross[c["id"]])
    rep = Counter(kept=0, wrong=0, unusable=0, unreviewed=0, spare=0, retired=0)
    if any(e.get("p53") for e in queue):
        rep.update(trusted=0, capped=0)
    rows, taken, p53 = [], set(), []
    for e in queue:
        v = _verdict(review, e)
        if v not in (None, "keep"):
            rep[v] += 1
            continue
        if v is None and (not e.get("p53") or e.get("sampled")):
            rep["unreviewed"] += 1
            continue
        if e["id"] in retired:
            rep["retired"] += 1
            continue
        p = prompts[e["source"]]
        if kind_of(p) == "still" or e.get("p53"):  # one clip per scene prompt
            if e["source"] in taken:
                rep["spare"] += 1
                continue
            taken.add(e["source"])
        if e.get("p53"):
            p53.append((v, e, p))
            continue
        m["clips"].append(_entry(e, p))
        rows.append(licence_row(e, p, prompts, day))
        rep["kept"] += 1
    used = Counter()
    for v, e, p in sorted(p53, key=lambda t: t[0] != "keep"):  # stable: reviewed first, then queue order
        cls = next(iter(e["labels"].items()))
        if used[cls] >= P53_CAP[cls[1]]:
            rep["capped"] += 1
            continue
        used[cls] += 1
        m["clips"].append(_entry(e, p))
        rows.append(licence_row(e, p, prompts, day))
        rep["kept" if v == "keep" else "trusted"] += 1
    return m, rows, dict(rep)


def own_entries(queue: list, prompts: dict) -> list:
    """Queue entries whose prompt is on this branch. The Pi's queue also holds clips from other branches' prompts
    (P45 and P53 run in parallel); those are that branch's to admit, and stay in the manifest as they are."""
    return [e for e in queue if e["source"] in prompts]


def admitted_files(manifest: dict, queue: list) -> list:
    """Harness-relative files of the generated clips now in the manifest (what sync.sh fetch copies back)."""
    queued = {e["id"] for e in queue}
    return [c["file"][len(PREFIX):] for c in manifest["clips"] if c["id"] in queued]


def carried_rows(text: str, manifest: dict, queue: list) -> list:
    """Rows of the generated sections for clips still in the manifest but not in this queue: the committed queue
    is one branch's slice of the Pi's, so the other branch's clips keep their rows as they keep their entries."""
    gen = text[min((i for i in (text.find(SECTION), text.find(P53_SECTION)) if i >= 0), default=len(text)):]
    queued = {e["id"] for e in queue}
    keep = {c["file"][len(PREFIX):] for c in manifest["clips"] if c["id"] not in queued}
    return [ln for ln in gen.splitlines()
            if ln.startswith("| `") and ln.split("`")[1] in keep]


def licence_text(text: str, rows: list) -> str:
    """Rewrites the P45 and P53 generated sections; P53 rows are the gen-p53-* files."""
    head = text.split(SECTION)[0].split(P53_SECTION)[0].rstrip() + "\n"
    p53 = [r for r in rows if "gen-p53-" in r.split("|")[1]]
    p45 = [r for r in rows if r not in p53]
    if p45:
        head += (f"\n{SECTION}\n\nSynthetic test media made with `tools/clipgen` on the Sprint 2 quota project and reviewed "
                 "by the owner on the P45 review page (`tools/clipgen/review/review.json`). Prompts avoid brands, readable text "
                 "(except the deliberate sign trap), children and real people.\n\n" + TABLE + "\n".join(p45) + "\n")
    if p53:
        head += (f"\n{P53_SECTION}\n\nSynthetic test media for custom rules beyond the home (P53), made with `tools/clipgen` "
                 "on the Sprint 2 quota project by the autonomous Pi loop. Labels are by construction; the owner checked a "
                 "random sample and every clip the cloud run disagreed with (`tools/clipgen/review/review.json`). Prompts "
                 "avoid brands, readable text, children and real people.\n\n" + TABLE + "\n".join(p53) + "\n")
    return head


def counts(manifest: dict) -> dict:
    out = {}
    for c in manifest["clips"]:
        for k, v in c["labels"].items():
            pos, neg = out.get(k, (0, 0))
            out[k] = (pos + v, neg + (not v))
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--write", action="store_true")
    ap.add_argument("--files", action="store_true", help="print the files of the admitted generated clips and exit")
    ap.add_argument("--date", default=date.today().isoformat())
    a = ap.parse_args()
    queue = json.loads((HERE / "review" / "queue.json").read_text())["clips"]
    rp = HERE / "review" / "review.json"
    review = json.loads(rp.read_text()) if rp.exists() else {}
    prompts = {c["name"]: c for c in json.loads((HERE / "prompts.json").read_text())["clips"]}
    own = own_entries(queue, prompts)
    if len(own) < len(queue):
        print(f"skipped {len(queue) - len(own)} queue entries whose prompts are on another branch", file=sys.stderr)
    queue = own
    mpath = CLIPS / "manifest.json"
    m, rows, rep = apply(queue, review, json.loads(mpath.read_text()), prompts, a.date, CROSS_LABELS)
    if a.files:
        print("\n".join(admitted_files(m, queue)))
        return 0
    print("review:", rep)
    for k, (pos, neg) in sorted(counts(m).items()):
        print(f"  {k:16} {pos:3} pos {neg:3} neg {'' if pos >= 10 and neg >= 15 else '  <- below 10/15'}")
    if a.write:
        mpath.write_text(json.dumps(m, indent=1, ensure_ascii=False) + "\n")
        lp = CLIPS / "LICENSES.md"
        text = lp.read_text()
        lp.write_text(licence_text(text, carried_rows(text, m, queue) + rows))
        print(f"wrote {mpath} and {lp}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
