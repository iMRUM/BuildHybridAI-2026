"""Shared config for the P70 live-capture pipeline on the Pi: cutoff, disk floor, paths, stream list."""
import json
import os
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

# Pi cutoff (owner, 2026-11-23): the quota is free until Mon 2026-11-23 midnight PT, so every unit (and P53's loop,
# which revokes the quota login at its own stop) stops at 23:59 PT.
STOP_AT = datetime.fromisoformat(os.environ.get("LIVECAP_STOP_AT", "2026-11-23T23:59:00-08:00"))
# Second stop: if the quota account is still signed in on the Pi by then, the labeller revokes it.
REVOKE_AT = datetime.fromisoformat(os.environ.get("LIVECAP_REVOKE_AT", "2026-11-24T00:00:00-08:00"))
MIN_FREE_GB = float(os.environ.get("LIVECAP_MIN_FREE_GB", "5"))
LICENSE_KINDS = {"public-domain", "cc0", "cc-by", "cc-by-sa", "scored-only"}


NOT_ALLOWED_HOSTS = ("youtube.com", "youtu.be", "googlevideo.com")


def allowed(side: dict) -> bool:
    """Hackathon-allowed source (owner, 2026-11-23): a free license, fetched without a ToS-gray tool. Anything from
    YouTube is not allowed, whatever its license: it is labelled last and never committed (Drive is fine)."""
    lic = side.get("license") or {}
    src = str(lic.get("source", "")).lower()
    return lic.get("kind", "scored-only") != "scored-only" and not any(h in src for h in NOT_ALLOWED_HOSTS)


def now() -> datetime:
    return datetime.now(timezone.utc)


def past_stop(at: datetime | None = None) -> bool:
    return (at or now()) >= STOP_AT


def disk_low(path: Path, min_gb: float = MIN_FREE_GB) -> bool:
    return shutil.disk_usage(path).free < min_gb * 1e9


def home() -> Path:
    return Path(os.environ.get("LIVECAP_HOME", Path.home() / "hearthguard-live"))


def log(unit: str, msg: str) -> None:
    print(f"{now():%Y-%m-%dT%H:%M:%SZ} {unit}: {msg}", file=sys.stderr, flush=True)


def load_rules(rules_path: Path) -> list[dict]:
    return json.loads(Path(rules_path).read_text())["rules"]


def load_streams(path: Path, rules_path: Path) -> list[dict]:
    known = {r["id"] for r in load_rules(rules_path)}
    streams = json.loads(Path(path).read_text())["streams"]
    seen = set()
    for s in streams:
        sid = s.get("id")
        if not sid or sid in seen:
            raise ValueError(f"duplicate or missing stream id: {sid!r}")
        seen.add(sid)
        if not s.get("url") or not s.get("room"):
            raise ValueError(f"{sid}: url and room are required")
        if not s.get("rules"):
            raise ValueError(f"{sid}: rules must not be empty")
        for r in s["rules"]:
            if r not in known:
                raise ValueError(f"{sid}: unknown rule {r!r}")
        for k in ("audio", "people"):
            if not isinstance(s.get(k), bool):
                raise ValueError(f"{sid}: {k} must be true or false")
        lic = s.get("license") or {}
        if lic.get("kind") not in LICENSE_KINDS or not all(lic.get(k) for k in ("source", "attribution", "checked")):
            raise ValueError(f"{sid}: license needs kind in {sorted(LICENSE_KINDS)}, source, attribution, checked")
    return streams
