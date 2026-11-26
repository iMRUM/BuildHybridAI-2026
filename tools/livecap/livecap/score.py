"""Rescores a saved P70 harness run with the owner's review verdicts, offline (the quota is closed).

Each run row carries the oracle label it was scored against. The owner's verdicts (review.json from the Pi's review
page) are applied as fetch applies them: Keep leaves the labels, Wrong flips the named rule (or the only rule),
Unusable or an unnamed Wrong on a multi-rule entry drops the clip. Scoring mirrors tools/harness/src/metrics.ts,
app column: web decide() at the rule's threshold, and an audio row whose trigger gate did not fire is dismissed,
unless the mic's heartbeat (P77) asks that rule anyway: the live set's custom audio rules (--no-heartbeat: pre-P77).
That assumes the sound is going on when the 10-min heartbeat comes: right for steady sound, an upper bound otherwise.
  python3 -m livecap.score <run.json> <review.json> <liveclips dir> [--no-heartbeat]   prints the per-rule table
  python3 -m livecap.score --apply <review.json> <liveclips dir>      writes the corrections into the manifests
"""
import json
import math
import sys
from pathlib import Path

from .fetch import apply_verdict

PREFIX = "live-"


def relabel(rows: list[dict], verdicts: dict) -> tuple[list[dict], dict]:
    """Rows with the owner's corrections applied; counts of kept, flipped and dropped clips."""
    by_clip: dict[str, list[dict]] = {}
    for r in rows:
        by_clip.setdefault(r["clipId"], []).append(r)
    out, n = [], {"reviewed": 0, "flipped": 0, "dropped": 0}
    for cid, rs in by_clip.items():
        eid = cid[len(PREFIX):] if cid.startswith(PREFIX) else cid
        v = verdicts.get(eid)
        if v:
            n["reviewed"] += 1
        labels = {r["ruleId"]: r["label"] for r in rs}
        e = apply_verdict({"id": eid, "labels": labels}, v)
        if e is None:
            n["dropped"] += 1
            continue
        if e["labels"] != labels:
            n["flipped"] += 1
        out += [dict(r, label=e["labels"][r["ruleId"]]) for r in rs]
    return out, n


def decide(row: dict, threshold: float, heartbeat_rules: set[str] | frozenset = frozenset()) -> str:
    """`heartbeat_rules` (P77): custom audio rules the mic's heartbeat asks even when the trigger did not fire."""
    res = row["result"]
    if not res.get("ok"):
        return "undecided"
    if row.get("gate") and not row["gate"].get("triggered") and row["ruleId"] not in heartbeat_rules:
        return "dismissed"
    return "confirmed" if res.get("match") and res.get("confidence", 0) >= threshold else "dismissed"


def _pct(sorted_: list[float], p: float) -> float | None:
    if not sorted_:
        return None
    i = (len(sorted_) - 1) * p
    lo, hi = math.floor(i), math.ceil(i)
    return sorted_[lo] + (sorted_[hi] - sorted_[lo]) * (i - lo)


def score(rows: list[dict], thresholds: dict, committed: set[str],
          heartbeat_rules: set[str] | frozenset = frozenset()) -> list[dict]:
    stats: dict[str, dict] = {}
    for r in rows:
        s = stats.setdefault(r["ruleId"], {"rule": r["ruleId"], "tp": 0, "fp": 0, "fn": 0, "tn": 0, "errors": 0,
                                            "cost": 0.0, "lat": [], "pos": 0, "neg": 0, "committed": 0, "local": 0})
        s["pos" if r["label"] else "neg"] += 1
        s["committed" if r["clipId"] in committed else "local"] += 1
        s["cost"] += r.get("costUsd") or 0
        d = decide(r, thresholds.get(r["ruleId"], 0.5), heartbeat_rules)
        if d == "undecided":
            s["errors"] += 1
            continue
        s["lat"].append(r["result"]["latencyMs"])
        yes = d == "confirmed"
        s["tp" if yes and r["label"] else "fp" if yes else "fn" if r["label"] else "tn"] += 1
    for s in stats.values():
        s["lat"].sort()
        s["precision"] = None if s["tp"] + s["fp"] == 0 else s["tp"] / (s["tp"] + s["fp"])
        s["recall"] = None if s["tp"] + s["fn"] == 0 else s["tp"] / (s["tp"] + s["fn"])
        s["p50"], s["p95"] = _pct(s["lat"], 0.5), _pct(s["lat"], 0.95)
        s["per_correct"] = None if s["tp"] + s["tn"] == 0 else s["cost"] / (s["tp"] + s["tn"])
    return list(stats.values())


def markdown(stats: list[dict], thresholds: dict) -> str:
    pct = lambda v: "–" if v is None else f"{round(v * 100)}%"
    sec = lambda v: "–" if v is None else f"{v / 1000:.1f} s"
    usd = lambda v: "–" if v is None else (f"${v:.5f}" if v < 0.01 else f"${v:.4f}")
    lines = ["| rule | TP | FP | FN | TN | precision | recall | p50 | p95 | errors | threshold | $ | $/correct | "
             "committed | scored-only | note |", "|" + "---|" * 16]
    for s in stats:
        note = "" if s["pos"] >= 3 and s["neg"] >= 3 else "n too small"
        lines.append(f"| {s['rule']} | {s['tp']} | {s['fp']} | {s['fn']} | {s['tn']} | {pct(s['precision'])} | "
                     f"{pct(s['recall'])} | {sec(s['p50'])} | {sec(s['p95'])} | {s['errors']} | "
                     f"{thresholds.get(s['rule'], 0.5)} | {usd(s['cost'])} | {usd(s['per_correct'])} | "
                     f"{s['committed']} | {s['local']} | {note} |")
    return "\n".join(lines)


def correct_manifest(manifest: dict, verdicts: dict) -> tuple[dict, list[dict]]:
    """The manifest with the owner's verdicts applied, and the entries it dropped."""
    kept, dropped = [], []
    for c in manifest["clips"]:
        eid = c["id"][len(PREFIX):] if c["id"].startswith(PREFIX) else c["id"]
        e = apply_verdict({"id": eid, "labels": c["labels"]}, verdicts.get(eid))
        if e is None:
            dropped.append(c)
        else:
            kept.append(dict(c, labels=e["labels"]))
    return dict(manifest, clips=kept), dropped


def apply(review: Path, liveclips: Path) -> None:
    """Writes the corrections into manifest.json and manifest.local.json; deletes dropped media and license lines."""
    verdicts = json.loads(review.read_text())
    liveclips = liveclips.resolve()
    repo = liveclips.parents[2]
    lic = liveclips / "LICENSES.md"
    for name in ("manifest.json", "manifest.local.json"):
        p = liveclips / name
        if not p.exists():
            continue
        m, dropped = correct_manifest(json.loads(p.read_text()), verdicts)
        p.write_text(json.dumps(m, indent=1) + "\n")
        for c in dropped:
            (repo / c["file"]).unlink(missing_ok=True)
            base = Path(c["file"]).name
            if lic.exists():
                lic.write_text("".join(l for l in lic.read_text().splitlines(True) if base not in l))
            print(f"{name}: dropped {c['id']}")


def main(argv: list[str]) -> None:
    if argv[0] == "--apply":
        return apply(Path(argv[1]), Path(argv[2]))
    no_hb = "--no-heartbeat" in argv
    argv = [a for a in argv if a != "--no-heartbeat"]
    run = json.loads(Path(argv[0]).read_text())
    verdicts = json.loads(Path(argv[1]).read_text())
    live = Path(argv[2])
    committed = {c["id"] for c in json.loads((live / "manifest.json").read_text())["clips"]}
    # P77: the live rules are all custom, so the mic's heartbeat asks the audio ones without a trigger.
    custom = json.loads((live / "custom-rules.json").read_text())["rules"]
    hb = frozenset() if no_hb else frozenset(r["id"] for r in custom if r["modality"] == "audio")
    rows, n = relabel(run["rows"], verdicts)
    th = run["meta"].get("thresholds", {})
    print(f"clips {len({r['clipId'] for r in run['rows']})}: owner reviewed {n['reviewed']}, "
          f"labels flipped on {n['flipped']}, dropped {n['dropped']}; heartbeat rules: {sorted(hb) or 'none'}\n")
    print(markdown(score(rows, th, committed, hb), th))
    if hb:
        print("\nHeartbeat rules assume the sound is present when the 10-min heartbeat comes "
              "(right for steady sound; an upper bound for short or intermittent sound).")


if __name__ == "__main__":
    main(sys.argv[1:])
