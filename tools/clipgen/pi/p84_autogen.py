#!/usr/bin/env python3
"""P84 runner on the owner's Pi (systemd user unit hearthguard-p84-autogen; the laptop may be off).

Round-robin over the 8 scenarios (see pick_next for the order): build one long clip into staged/, gate it, then publish it
and move it to final/<scenario>/ (pass) or move it to rejected/<scenario>/ with a .json reason (fail). The Drive
watcher (tools/drive-upload, p84-watch) uploads final/ and rejected/ as files arrive. At P84_STOP_AT it revokes the
lab account on the Pi and disables its own unit. Tokens are 1-hour access tokens minted from the Pi's gcloud login
(configuration hearthguard-quota), refreshed every 30 minutes.

env: P84_ROOT (~/hearthguard-p84), P84_WORKERS (3), P84_TARGET_SEC (15), P84_STOP_AT (2026-11-30T13:30:00-08:00),
     P84_GOAL (3), P84_HARD_AFTER (20), P84_HARD_RATE (0.05), P84_MIN_FREE_GB (3), P84_GCLOUD (gcloud), P84_SYSTEMCTL (systemctl)
"""
import json, os, shutil, subprocess, sys, threading, time, traceback
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLIPGEN = HERE.parent
sys.path.insert(0, str(CLIPGEN))
import p84_prompts as pr  # noqa: E402

ROOT = Path(os.environ.get("P84_ROOT", Path.home() / "hearthguard-p84"))
STOP_AT = os.environ.get("P84_STOP_AT", "2026-11-30T13:30:00-08:00")
GCLOUD = os.environ.get("P84_GCLOUD", "gcloud")
SYSTEMCTL = os.environ.get("P84_SYSTEMCTL", "systemctl")
CONFIG = "hearthguard-quota"
UNIT = "hearthguard-p84-autogen"
SEED0, SEEDS = 84, 400
GOAL = int(os.environ.get("P84_GOAL", "3"))
HARD_AFTER = int(os.environ.get("P84_HARD_AFTER", "20"))
HARD_RATE = float(os.environ.get("P84_HARD_RATE", "0.05"))
# Owner, 2026-11-29: these scenarios also take a clip at this realism (event shown), held in review/ until the
# owner keeps it on the review page (tools/clipgen/review/server.py on review/, port 8792).
HOLD = {k: int(v) for k, v in (x.split(":") for x in os.environ.get("P84_HOLD", "fall:2,cat:2").split(",") if x)}
HELD = "review/clips"
MEDIA = (".mp4", ".m4a")


def log(msg: str) -> None:
    print(f"{datetime.now(timezone.utc):%FT%TZ} p84: {msg}", flush=True)


def now() -> datetime:
    raw = os.environ.get("P84_NOW")
    return datetime.fromisoformat(raw.replace("Z", "+00:00")) if raw else datetime.now(timezone.utc)


def _names(root: Path, d: str, scenario: str, also: tuple = ()) -> set:
    p = root / d / scenario
    return {f.stem for f in p.iterdir() if f.suffix in MEDIA + also} if p.is_dir() else set()


def pick_next(root: Path, in_progress: set):
    """(scenario, variant, seed) for the next clip, then the first variant/seed pair not made, rejected or in
    progress yet. Scenarios below GOAL kept clips come first. A "hard" scenario (HARD_AFTER attempts or more,
    under HARD_RATE kept) waits until the others reach GOAL, so a scenario Veo rarely gets right (falls morph,
    baby prompts are filtered) does not take every attempt. Then the fewest kept or pending clips."""
    def count(s):
        return len(_names(root, "final", s) | _names(root, "staged", s) | _names(root, HELD, s)) + sum(1 for x in in_progress if x[0] == s)

    def hard(s):
        kept = len(_names(root, "final", s))
        tried = kept + len(_names(root, "rejected", s, (".failed",)))
        return tried >= HARD_AFTER and kept < HARD_RATE * tried

    order = sorted(pr.SCENARIOS, key=lambda s: (count(s) >= GOAL, hard(s), count(s), list(pr.SCENARIOS).index(s)))
    for scenario in order:
        # A .failed marker (build abandoned after its retry) counts as used: never rebuilt.
        used = _names(root, "final", scenario) | _names(root, "rejected", scenario, (".failed",)) | _names(root, "staged", scenario) | _names(root, HELD, scenario)
        for seed in range(SEED0, SEED0 + SEEDS):
            for v in pr.SCENARIOS[scenario]["variants"]:
                if f"{v['id']}-{seed}" not in used and (scenario, v["id"], seed) not in in_progress:
                    return scenario, v, seed
    return None


def title_of(clip: Path) -> str:
    stem = clip.stem.rsplit("-", 1)[0]
    return stem.replace("-", " ").capitalize()


def duration(p: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


PUBLISH_LOCK = threading.Lock()  # publish() reads, merges and rewrites manifest.json: one at a time


def settle(root: Path, scenario: str, clip: Path, result: dict, publish) -> Path:
    """Publishes a passing clip, then moves it to final/; a failing one goes to rejected/ with its reason.
    A gate error (not a verdict) leaves the clip in staged/, to be gated again on the next start."""
    if result.get("error"):
        log(f"{clip.name}: gate error, kept in staged/: {result['error']}")
        return clip
    if result["pass"]:
        try:
            with PUBLISH_LOCK:
                publish(clip, scenario, title_of(clip), int(round(duration(clip))))
            result = {**result, "published": True}
        except (Exception, SystemExit) as e:  # the freeze (exit 3) or a Storage error: keep the clip, unpublished
            result = {**result, "published": False, "publish_error": str(e)[:300]}
            log(f"{clip.name}: not published: {e}")
    if not result["pass"] and held_ok(scenario, result):
        dest = _move(clip, root / HELD / scenario, result, arrived=False)
        write_queue(root)
        return dest
    return _move(clip, root / ("final" if result["pass"] else "rejected") / scenario, result)


def held_ok(scenario: str, result: dict) -> bool:
    return (scenario in HOLD and bool(result.get("event")) and result.get("static", True) is not False
            and result.get("realism", 0) >= HOLD[scenario])


def _move(clip: Path, dest_dir: Path, result: dict, arrived: bool = True) -> Path:
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / clip.name
    (dest_dir / f"{clip.name}.json").write_text(json.dumps(result, indent=1))
    shutil.move(str(clip), dest)
    old = clip.parent / f"{clip.name}.json"
    if old.exists() and old != dest_dir / old.name:
        old.unlink()
    if arrived:
        (dest_dir.parent / ".arrived").touch()  # wakes hearthguard-p84-watch.path (it does not watch subfolders)
    return dest


def _held(root: Path) -> list:
    base = root / HELD
    return sorted(f for f in base.glob("*/*") if f.suffix in MEDIA) if base.is_dir() else []


def write_queue(root: Path) -> None:
    """review/queue.json in the P45 review page's format: one entry per held clip."""
    clips = []
    for f in _held(root):
        sc = f.parent.name
        try:
            res = json.loads((f.parent / f"{f.name}.json").read_text())
        except (OSError, ValueError):
            res = {}
        clips.append({"id": f"{sc}-{f.stem}", "file": f"{sc}/{f.name}", "kind": "audio" if f.suffix == ".m4a" else "video",
                      "batch": sc, "labels": {sc: True},
                      "prompt": f"{title_of(f)}. Gate: realism {res.get('realism', '?')}. {res.get('why', '')} Keep = publish it to the demo."})
    out = root / "review" / "queue.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps({"clips": clips}, indent=1))
    os.replace(tmp, out)


REVIEW_LOCK = threading.Lock()  # every worker calls apply_reviews; only one applies at a time, the others skip


def apply_reviews(root: Path, publish) -> None:
    """Applies the owner's verdicts from review/review.json: keep publishes the clip (final/), wrong or unusable
    rejects it. A clip whose publish fails stays held and is tried again next time."""
    if not REVIEW_LOCK.acquire(blocking=False):
        return
    try:
        _apply_reviews(root, publish)
    finally:
        REVIEW_LOCK.release()


def _apply_reviews(root: Path, publish) -> None:
    try:
        reviews = json.loads((root / "review" / "review.json").read_text())
    except (OSError, ValueError):
        return
    changed = False
    for f in _held(root):
        sc, r = f.parent.name, reviews.get(f"{f.parent.name}-{f.stem}")
        if not r or r.get("verdict") not in ("keep", "wrong", "unusable"):
            continue
        try:
            res = json.loads((f.parent / f"{f.name}.json").read_text())
        except (OSError, ValueError):
            res = {}
        res = {**res, "review": r}
        if r["verdict"] == "keep":
            try:
                with PUBLISH_LOCK:
                    publish(f, sc, title_of(f), int(round(duration(f))))
            except (Exception, SystemExit) as e:
                log(f"{f.name}: kept by the owner but not published: {e}")
                continue
            _move(f, root / "final" / sc, {**res, "published": True})
            log(f"{sc}/{f.name}: kept by the owner, published")
        else:
            _move(f, root / "rejected" / sc, res)
        changed = True
    if changed:
        write_queue(root)


def hold_from_rejected(root: Path, scenario: str, n: int) -> list:
    """Moves the n newest rejected clips that meet HOLD into review/ (one-off, 2026-11-29)."""
    d, picked = root / "rejected" / scenario, []
    for f in sorted((f for f in d.glob("*") if f.suffix in MEDIA), key=lambda f: f.stat().st_mtime, reverse=True) if d.is_dir() else []:
        try:
            res = json.loads((d / f"{f.name}.json").read_text())
        except (OSError, ValueError):
            continue
        if held_ok(scenario, res):
            picked.append(_move(f, root / HELD / scenario, res, arrived=False))
            if len(picked) == n:
                break
    write_queue(root)
    return picked


def stop_if_due(stop_at: str = STOP_AT, run=None) -> bool:
    if now() < datetime.fromisoformat(stop_at.replace("Z", "+00:00")):
        return False
    def _run(cmd):
        r = subprocess.run(cmd, capture_output=True, text=True)
        return r.returncode, r.stdout.strip()
    run = run or _run
    log(f"stop time {stop_at} reached: revoking the quota account on this Pi and disabling {UNIT}")
    _, acct = run([GCLOUD, "config", "get-value", "account", f"--configuration={CONFIG}"])
    if acct:
        rc, _ = run([GCLOUD, "auth", "revoke", acct])
        if rc != 0:  # the lab login holds objectAdmin on the judged bucket: exit 1 so systemd retries
            log("revoke failed: exiting 1 so systemd retries it (Restart=on-failure)")
            raise SystemExit(1)
    run([SYSTEMCTL, "--user", "disable", UNIT])
    return True


def disk_low() -> bool:
    return shutil.disk_usage(ROOT).free / 1e9 < float(os.environ.get("P84_MIN_FREE_GB", "3"))


class TokenClock:
    """A 1-hour access token, re-minted every 30 minutes, and at once while the last mint came back empty."""

    def __init__(self, mint):
        self.mint, self.value, self.at = mint, "", None

    def token(self, now: float | None = None) -> str:
        now = time.time() if now is None else now
        if not self.value or self.at is None or now - self.at > 1800:
            self.value = self.mint()
            self.at = now if self.value else None
        return self.value


def clients():
    """Veo (regional) and Gemini (global) clients whose token refreshes every 30 minutes."""
    import generate as cg
    sys.path.insert(0, str(CLIPGEN.parent / "mediagen"))
    from critique import GlobalVertex

    clock = TokenClock(cg.access_token)

    def fresh(cls):
        class Fresh(cls):
            def send(self, endpoint, body, model):
                self.token = clock.token()
                return super().send(endpoint, body, model)
        return Fresh
    import tempfile
    return fresh(cg.Vertex)("", Path(tempfile.mkdtemp())), fresh(GlobalVertex)("", Path(tempfile.mkdtemp()))


def gate_with_retry(gate, clip, scenario, gvx) -> dict:
    r = gate(clip, scenario, gvx)
    if r.get("error"):
        time.sleep(30)
        r = gate(clip, scenario, gvx)
    return r


def main() -> int:
    import p84_long, p84_gate, p84_publish
    os.environ.setdefault("CLIPGEN_STOP_AT", STOP_AT)
    workers = int(os.environ.get("P84_WORKERS", "3"))
    target = int(os.environ.get("P84_TARGET_SEC", "15"))
    ROOT.mkdir(parents=True, exist_ok=True)
    lock, in_progress, stop = threading.Lock(), set(), threading.Event()

    for clip in sorted((ROOT / "staged").rglob("*")) if (ROOT / "staged").is_dir() else []:  # left by a restart
        if clip.suffix in MEDIA:
            vx, gvx = clients()
            settle(ROOT, clip.parent.name, clip, gate_with_retry(p84_gate.gate, clip, clip.parent.name, gvx), p84_publish.publish)

    def worker(n):
        vx, gvx = clients()
        while not stop.is_set():
            if stop_if_due():
                stop.set(); return
            try:
                apply_reviews(ROOT, p84_publish.publish)
            except Exception:
                log(f"w{n}: review apply failed: {traceback.format_exc()[-300:]}")
            if disk_low():
                log("disk floor reached: waiting"); time.sleep(600); continue
            with lock:
                job = pick_next(ROOT, in_progress)
                if job:
                    in_progress.add((job[0], job[1]["id"], job[2]))
            if not job:
                log("nothing left to make"); return
            scenario, var, seed = job
            try:
                log(f"w{n}: {scenario}/{var['id']}-{seed} start")
                clip = p84_long.build(scenario, var, target, ROOT, vx, seed, stage="staged")
                if clip:
                    res = gate_with_retry(p84_gate.gate, clip, scenario, gvx)
                    dest = settle(ROOT, scenario, clip, res, p84_publish.publish)
                    log(f"w{n}: {dest.relative_to(ROOT)} realism {res['realism']} event {res['event']} {res['why']}")
                else:
                    (ROOT / "rejected" / scenario).mkdir(parents=True, exist_ok=True)
                    (ROOT / "rejected" / scenario / f"{var['id']}-{seed}.failed").write_text("build failed\n")
                    time.sleep(30)
            except SystemExit as e:  # generate.py's deadline/stop/disk guards
                log(f"w{n}: stopped by a guard (exit {e.code})")
                if stop_if_due():
                    stop.set()
                return
            except Exception:
                log(f"w{n}: {traceback.format_exc()[-600:]}")
                time.sleep(60)
            finally:
                with lock:
                    in_progress.discard((scenario, var["id"], seed))

    threads = [threading.Thread(target=worker, args=(i,), daemon=True) for i in range(workers)]
    for i, t in enumerate(threads):
        t.start(); time.sleep(20 if i < workers - 1 else 0)
    for t in threads:
        t.join()
    while not stop_if_due():  # stay up so the credential is revoked at the stop time; owner verdicts still apply
        try:
            apply_reviews(ROOT, p84_publish.publish)
        except Exception:
            log(f"review apply failed: {traceback.format_exc()[-300:]}")
        time.sleep(60)
    return 0


if __name__ == "__main__":
    if sys.argv[1:2] == ["--hold-from-rejected"]:  # --hold-from-rejected <scenario> <n>
        for p in hold_from_rejected(ROOT, sys.argv[2], int(sys.argv[3])):
            print(p)
        raise SystemExit(0)
    raise SystemExit(main())
