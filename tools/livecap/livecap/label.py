"""Labels each new clip with the oracle as soon as it is cut, and keeps the live review queue up to date.

Stops before any call at the cutoff. At REVOKE_AT, if the quota account is still signed in on the Pi (P53's 23:59
PT revoke did not run), it revokes it itself, then exits.
Run: python3 -m livecap.label [--queue-only]   (unit hearthguard-live-label)
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

from . import common, oracle

UNIT = "label"
MAX_ATTEMPTS = 3
WORKERS = int(os.environ.get("LIVECAP_LABEL_WORKERS", "6"))


def rules_for(side: dict, rules: list[dict]) -> list[dict]:
    has_audio = "audio" in side["files"]
    return [r for r in rules if r["id"] in side["rules"] and (r["modality"] == "visual" or has_audio)]


def label_one(side: dict, clips: Path, rules: list[dict], caller, at: datetime | None = None) -> dict | None:
    """One oracle call for one clip. None (no call) after the cutoff. RateLimited propagates without an attempt."""
    if common.past_stop(at):
        return None
    use = rules_for(side, rules)
    media = [((clips / side["files"]["visual"]).read_bytes(), "video/mp4")]
    if "audio" in side["files"]:
        media.append(((clips / side["files"]["audio"]).read_bytes(), "audio/mpeg"))
    side = dict(side)
    t0 = time.time()
    try:
        resp = caller(oracle.build_request(use, media))
        out = oracle.parse(resp, [r["id"] for r in use])
    except oracle.RateLimited:
        raise
    except oracle.OracleError as e:
        side["attempts"] = side.get("attempts", 0) + 1
        side["error"] = str(e)[:300]
        return side
    side["attempts"] = side.get("attempts", 0) + 1
    side.pop("error", None)
    side.update(out)
    side["oracle"] = {"model": oracle.MODEL, "ms": int((time.time() - t0) * 1000),
                      "tokens": (resp.get("usageMetadata") or {}).get("totalTokenCount")}
    return side


def done(side: dict) -> bool:
    if "labels" in side:
        return True
    # Failures from an expired token were never the clip's fault: retry those.
    return side.get("attempts", 0) >= MAX_ATTEMPTS and not str(side.get("error", "")).startswith("HTTP 401")


def pick_batch(todo: list[dict], n: int) -> list[dict]:
    """Allowed sources first; clips from unallowed sources only when no allowed clip is waiting (owner, 2026-11-23)."""
    return ([s for s in todo if common.allowed(s)] or todo)[:n]


def _h(seed: str, rule: str, cid: str) -> float:
    return int(hashlib.sha256(f"{seed}/{rule}/{cid}".encode()).hexdigest()[:12], 16) / 16 ** 12


def sample(clips: list[dict], rule: str, seed: str = "p70", rate: float = 0.2, min_n: int = 5) -> set[str]:
    """Stable per-clip hash sample: a clip, once sampled, stays sampled as more clips arrive."""
    sides = {v: sorted((_h(seed, rule, c["id"]), c["id"]) for c in clips if c.get("labels", {}).get(rule) is v)
             for v in (True, False)}
    picked = {cid for side in sides.values() for h, cid in side if h < rate}
    for side in sides.values():  # both sides represented
        if side and not any(cid in picked for _, cid in side):
            picked.add(side[0][1])
    rest = sorted(x for side in sides.values() for x in side if x[1] not in picked)
    while len(picked) < min_n and rest:
        picked.add(rest.pop(0)[1])
    return picked


def queue_entries(side: dict, rules: dict, sampled: set[str], flags: dict) -> list[dict]:
    out = []
    for kind, mod, suffix in (("video", "visual", ""), ("audio", "audio", "-audio")):
        f = side["files"].get("visual" if mod == "visual" else "audio")
        labels = {k: v for k, v in side.get("labels", {}).items()
                  if isinstance(v, bool) and rules.get(k, {}).get("modality") == mod}
        if not f or not labels:
            continue
        eid = side["id"] + suffix
        why = "; ".join(f"{k}: {side.get('reasons', {}).get(k, '')}" for k in labels)
        out.append({"id": eid, "file": f, "kind": kind, "labels": labels, "room": side.get("room", ""),
                    "batch": side.get("stream", ""), "sampled": eid in sampled, "flag": flags.get(eid),
                    "prompt": f"{side.get('stream')} at {side.get('captured_utc')} UTC. Oracle: {why}"})
    return out


def load_sides(clips: Path) -> list[dict]:
    out = []
    for p in sorted(clips.glob("*.json")):
        try:
            out.append(json.loads(p.read_text()))
        except (json.JSONDecodeError, OSError):
            pass  # being written
    return out


def write_json(path: Path, obj) -> None:
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-", suffix=".json")
    with os.fdopen(fd, "w") as f:
        json.dump(obj, f, indent=1)
    os.replace(tmp, path)


def write_queue(clips: Path, review: Path, rules: list[dict]) -> int:
    by_id = {r["id"]: r for r in rules}
    sides = [s for s in load_sides(clips) if "labels" in s]
    sampled = set()
    for r in rules:
        ids = sample(sides, r["id"])
        sampled |= {i + ("-audio" if r["modality"] == "audio" else "") for i in ids}
    fp = review / "flags.json"
    flags = json.loads(fp.read_text()) if fp.exists() else {}
    (review / "clips").mkdir(parents=True, exist_ok=True)
    entries = [e for s in sides for e in queue_entries(s, by_id, sampled, flags)]
    for e in entries:
        dst = review / "clips" / e["file"]
        if not dst.exists():
            os.link(clips / e["file"], dst)
    entries.sort(key=lambda e: (e["flag"] is None, not e["sampled"], e["id"]))
    write_json(review / "queue.json", {"clips": entries})
    return len(entries)


def backup_revoke() -> None:
    acct = subprocess.run(["gcloud", "config", "get-value", "account", "--configuration", "hearthguard-quota"],
                          capture_output=True, text=True).stdout.strip()
    listed = subprocess.run(["gcloud", "auth", "list", "--format=value(account)"], capture_output=True, text=True).stdout
    if acct and acct in listed.split():
        r = subprocess.run(["gcloud", "auth", "revoke", acct], capture_output=True, text=True)
        common.log(UNIT, f"backup revoke of the quota account: exit {r.returncode}")
    else:
        common.log(UNIT, "quota account already revoked on this Pi")


def main() -> None:
    root = common.home()
    rules = common.load_rules(root / "app" / "custom-rules.json")
    clips, review = root / "clips", root / "review"
    review.mkdir(parents=True, exist_ok=True)
    if "--queue-only" in sys.argv:
        print(write_queue(clips, review, rules), "queue entries")
        return
    calls = root / "calls.jsonl"
    tok, tok_at, pause = "", 0.0, 0.0
    while not common.past_stop():
        todo = [s for s in load_sides(clips) if not done(s)]
        if not todo:
            time.sleep(20)
            continue
        # gcloud may return a cached token close to expiry, so refresh often and at once after any 401.
        if time.time() - tok_at > 600:
            tok, tok_at = oracle.token(), time.time()
        caller = lambda req, t=tok: oracle.call(req, t)  # noqa: E731

        def work(side):
            try:
                return label_one(side, clips, rules, caller)
            except oracle.AuthExpired:
                return "auth"
            except oracle.RateLimited as e:
                common.log(UNIT, f"{side['id']}: {e}")
                return "rate"
            except Exception as e:  # never let one clip stop the loop
                common.log(UNIT, f"{side['id']}: {e}")
                return dict(side, attempts=side.get("attempts", 0) + 1, error=str(e)[:300])

        batch = pick_batch(todo, WORKERS * 4)
        with ThreadPoolExecutor(WORKERS) as ex:
            results = list(ex.map(work, batch))
        rate = sum(1 for r in results if r == "rate")
        if "auth" in results:
            common.log(UNIT, f"{results.count('auth')} calls got 401: refreshing the token")
            tok_at = 0.0
        with calls.open("a") as f:
            for r in results:
                if isinstance(r, dict):
                    write_json(clips / f"{r['id']}.json", r)
                    f.write(json.dumps({"id": r["id"], "at": common.now().isoformat(), "ok": "labels" in r,
                                        "error": r.get("error"), **(r.get("oracle") or {})}) + "\n")
        n = write_queue(clips, review, rules)
        common.log(UNIT, f"labelled {sum(1 for r in results if isinstance(r, dict) and 'labels' in r)}"
                         f"/{len(results)}, rate-limited {rate}, backlog {len(todo) - len(results)} (allowed {sum(map(common.allowed, todo))}), queue {n}")
        pause = min(max(pause * 2, 15), 300) if rate else 0
        time.sleep(pause)
    common.log(UNIT, "cutoff reached: no more oracle calls")
    while common.now() < common.REVOKE_AT:
        time.sleep(60)
    backup_revoke()


if __name__ == "__main__":
    main()
