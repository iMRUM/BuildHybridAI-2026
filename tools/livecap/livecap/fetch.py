"""Builds the harness's live clip set (tools/harness/liveclips) from the Pi's labelled clips and the owner's verdicts.

Per rule: all positives up to the cap, then negatives (scene cuts first, spread across streams). Each review entry
keeps only the labels of the rules it was picked for, so a common rule cannot overflow its cap. Cleared clips (free
license, no people) are committed within a byte budget; everything else goes to the gitignored local/ set.
  python3 -m livecap.fetch --plan <fetch dir>              prints the media files to copy from the Pi
  python3 -m livecap.fetch --write <fetch dir> <out root>  writes manifests, LICENSES.md and the media
"""
import hashlib
import json
import shutil
import sys
from pathlib import Path

CAP_POS, CAP_NEG = 30, 40
BUDGET = 25_000_000
FRAMES = {"startSec": 1, "count": 3, "spacingMs": 2500}
REL = "tools/harness/liveclips"


def _h(*parts: str) -> str:
    return hashlib.sha256("/".join(parts).encode()).hexdigest()


def _keywords(rid: str) -> list[str]:
    return [rid, rid.replace("-", " "), rid.split("-")[0]]


def entries(side: dict, modality: dict) -> list[dict]:
    out = []
    for kind, mod, suffix, fkey in (("video", "visual", "", "visual"), ("audio", "audio", "-audio", "audio")):
        f = side["files"].get(fkey)
        labels = {k: v for k, v in side.get("labels", {}).items() if modality[k] == mod and isinstance(v, bool)}
        if f and labels:
            out.append({"id": side["id"] + suffix, "kind": kind, "file": f, "labels": labels, "side": side})
    return out


def apply_verdict(e: dict, verdict: dict | None) -> dict | None:
    if not verdict:
        return e
    v = verdict.get("verdict")
    if v == "unusable":
        return None
    if v != "wrong":
        return e
    note = (verdict.get("note") or "").lower()
    named = [k for k in e["labels"] if any(w in note for w in _keywords(k))]
    if not named:
        if len(e["labels"]) != 1:
            return None
        named = list(e["labels"])
    return dict(e, labels={k: (not v) if k in named else v for k, v in e["labels"].items()})


def select(sides: list[dict], verdicts: dict, rules: list[dict], cap_pos: int = CAP_POS, cap_neg: int = CAP_NEG,
           seed: str = "p70") -> list[dict]:
    modality = {r["id"]: r["modality"] for r in rules}
    pool = []
    for s in sides:
        if "labels" not in s:
            continue
        for k in s["labels"]:
            if k not in modality:
                raise ValueError(f"{s['id']}: unknown rule {k!r}")
        for e in entries(s, modality):
            e = apply_verdict(e, verdicts.get(e["id"]))
            if e:
                pool.append(e)
    chosen: dict[str, set[str]] = {}
    for rid in modality:
        pos = sorted((e for e in pool if e["labels"].get(rid) is True), key=lambda e: _h(seed, rid, e["id"]))
        neg = [e for e in pool if e["labels"].get(rid) is False]
        by_stream: dict[str, list[dict]] = {}
        for e in sorted(neg, key=lambda e: (e["side"].get("reason") != "scene", _h(seed, rid, e["id"]))):
            by_stream.setdefault(e["side"]["stream"], []).append(e)
        spread = []
        while any(by_stream.values()):  # round robin across streams
            for k in sorted(by_stream):
                if by_stream[k]:
                    spread.append(by_stream[k].pop(0))
        for e in pos[:cap_pos] + spread[:cap_neg]:
            chosen.setdefault(e["id"], set()).add(rid)
    out = []
    for e in pool:
        if e["id"] in chosen:
            out.append(dict(e, labels={k: v for k, v in e["labels"].items() if k in chosen[e["id"]]}))
    return sorted(out, key=lambda e: e["id"])


def cleared(side: dict) -> bool:
    return (side.get("license", {}).get("kind", "scored-only") != "scored-only" and side.get("people") is False
            and side.get("people_visible") is False)


def write(selected: list[dict], media: Path, out: Path, budget_bytes: int = BUDGET) -> dict:
    for sub in ("visual", "audio", "local/visual", "local/audio"):
        d = out / sub
        if d.exists():
            shutil.rmtree(d)
        d.mkdir(parents=True)
    committed, local, lic_lines, used = [], [], [], 0
    for e in selected:
        s, src = e["side"], media / e["file"]
        size = src.stat().st_size
        sub = "visual" if e["kind"] == "video" else "audio"
        keep = cleared(s) and used + size <= budget_bytes
        rel = f"{sub}/{e['file']}" if keep else f"local/{sub}/{e['file']}"
        shutil.copy2(src, out / rel)
        m = {"id": f"live-{e['id']}", "file": f"{REL}/{rel}", "modality": "visual" if sub == "visual" else "audio",
             "labels": e["labels"], "room": s["room"],
             "note": f"P70 live: {s['stream']} at {s['captured_utc']} ({s.get('reason')}); oracle {s.get('oracle', {}).get('model', '')}"}
        if sub == "visual":
            m["frames"] = dict(FRAMES)
        if keep:
            used += size
            committed.append(m)
            L = s["license"]
            lic_lines.append(f"| `{rel}` | {L['attribution']} | {L['kind']} | {L['source']} | {s['captured_utc']} |")
        else:
            local.append(m)
    (out / "manifest.json").write_text(json.dumps({"clips": committed}, indent=1) + "\n")
    (out / "manifest.local.json").write_text(json.dumps({"clips": local}, indent=1) + "\n")
    (out / "LICENSES.md").write_text(
        "# Live clips (P70): licenses\n\n"
        "Clips cut from public live cameras on 2026-11-22/23. Only clips whose source is public domain or under a free\n"
        "license, and that show no identifiable people, are committed. All others are scored only and never committed\n"
        "(`local/`, gitignored).\n\n"
        "| file | author | license | source | captured (UTC) |\n|---|---|---|---|---|\n" + "\n".join(lic_lines) + "\n")
    return {"committed": len(committed), "local": len(local), "bytes": used}


def load(fetch_dir: Path) -> tuple[list[dict], dict]:
    sides = [json.loads(p.read_text()) for p in sorted((fetch_dir / "sidecars").glob("*.json"))]
    rv = fetch_dir / "review.json"
    return sides, (json.loads(rv.read_text()) if rv.exists() else {})


def main(argv: list[str]) -> None:
    rules_path = Path(__file__).resolve().parents[2] / "harness" / "liveclips" / "custom-rules.json"
    rules = json.loads(rules_path.read_text())["rules"]
    if argv[:1] == ["--plan"]:
        sides, verdicts = load(Path(argv[1]))
        print("\n".join(sorted({e["file"] for e in select(sides, verdicts, rules)})))
    elif argv[:1] == ["--write"]:
        fd = Path(argv[1])
        sides, verdicts = load(fd)
        print(json.dumps(write(select(sides, verdicts, rules), fd / "media", Path(argv[2]))))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
