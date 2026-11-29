"""Policy for the hosted stream relay (P86): which sources, which users, how many.

Used by guard.py only in hosted mode (GUARD_HOSTED=1). Local mode never imports PyJWT, so the
laptop guard keeps running on the standard library alone.
"""
from __future__ import annotations

import asyncio
import ipaddress
import json
import re
import time
import urllib.request
from typing import Awaitable, Callable
from urllib.parse import urlsplit

PROJECT = "hearthguard-2026"
ISSUER = f"https://securetoken.google.com/{PROJECT}"
HOSTED_ORIGINS = {"https://hearthguard-2026.web.app", "https://hearthguard-2026.firebaseapp.com"}
MAX_TOTAL = 20
MAX_PER_IP = 3
MAX_PER_USER = 3  # owner, 2026-11-29: one stream per camera, up to 3 cameras per user
SCHEMES = {"rtsp", "rtsps", "rtmp", "rtmps", "http", "https"}
KEYS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
METADATA_NAMES = {"metadata.google.internal", "metadata", "metadata.google.internal."}

CGNAT = ipaddress.ip_network("100.64.0.0/10")


class Refused(Exception):
    """A request the relay will not serve; `code` is sent to the hub as hg:<code>."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def is_blocked_ip(ip: str) -> bool:
    try:
        a = ipaddress.ip_address(ip.split("%", 1)[0])
    except ValueError:
        return True
    if isinstance(a, ipaddress.IPv6Address) and a.ipv4_mapped is not None:
        a = a.ipv4_mapped
    if isinstance(a, ipaddress.IPv4Address) and a in CGNAT:
        return True
    return a.is_private or a.is_loopback or a.is_link_local or a.is_multicast or a.is_unspecified or a.is_reserved


Resolve = Callable[[str], Awaitable[list[str]]]


async def system_resolve(host: str) -> list[str]:
    infos = await asyncio.get_running_loop().getaddrinfo(host, None)
    return [i[4][0] for i in infos]


async def check_src(src: str, resolve: Resolve) -> None:
    """Refuse anything but a stream URL whose host is public. Raises Refused."""
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", src or ""):
        raise Refused("bad-src")  # also catches go2rtc's own prefixes: exec:, ffmpeg:, echo:
    try:
        u = urlsplit(src)
        host = u.hostname
    except ValueError:
        raise Refused("bad-src")
    if u.scheme.lower() not in SCHEMES or not host:
        raise Refused("bad-src")
    host = host.lower()
    if host in METADATA_NAMES:
        raise Refused("private")
    try:
        ipaddress.ip_address(host.split("%", 1)[0])
        addrs = [host]
    except ValueError:
        try:
            addrs = await resolve(host)
        except (OSError, UnicodeError):
            raise Refused("bad-src")
        if not addrs:
            raise Refused("bad-src")
    if any(is_blocked_ip(a) for a in addrs):
        raise Refused("private")


def verify_token(token: str | None, keys: dict[str, str], now: float) -> str:
    """A Firebase ID token for this project -> its uid. Raises Refused("unauthenticated")."""
    import jwt  # hosted mode only
    from cryptography import x509

    if not token:
        raise Refused("unauthenticated")
    try:
        kid = jwt.get_unverified_header(token).get("kid")
        pem = keys.get(kid or "")
        if not pem:
            raise Refused("unauthenticated")
        key = x509.load_pem_x509_certificate(pem.encode()).public_key()
        claims = jwt.decode(
            token,
            key,
            algorithms=["RS256"],
            audience=PROJECT,
            issuer=ISSUER,
            options={"require": ["exp", "iat", "aud", "iss", "sub"]},
            leeway=30,
        )
    except Refused:
        raise
    except Exception:
        raise Refused("unauthenticated")
    sub = claims.get("sub")
    if not isinstance(sub, str) or not sub or claims["exp"] < now - 30:
        raise Refused("unauthenticated")
    return sub


class KeyCache:
    """Google's securetoken certificates, refetched when their max-age runs out."""

    def __init__(self, url: str = KEYS_URL):
        self.url = url
        self.keys: dict[str, str] = {}
        self.expires = 0.0
        self.lock = asyncio.Lock()

    def _fetch(self) -> tuple[dict[str, str], float]:
        with urllib.request.urlopen(self.url, timeout=10) as r:
            m = re.search(r"max-age=(\d+)", r.headers.get("Cache-Control", ""))
            return json.loads(r.read()), float(m.group(1)) if m else 3600.0

    async def get(self) -> dict[str, str]:
        async with self.lock:
            if time.time() >= self.expires:
                keys, age = await asyncio.to_thread(self._fetch)
                self.keys, self.expires = keys, time.time() + age
            return self.keys


class Limits:
    """One open relay socket per camera (a new one for the same camera, a reload, replaces the
    old), MAX_PER_USER cameras per user, MAX_PER_IP per client address (anonymous sign-ins are
    free, so uids alone do not stop one client filling the relay), and MAX_TOTAL in all."""

    def __init__(self, total: int = MAX_TOTAL, per_ip: int = MAX_PER_IP, per_user: int = MAX_PER_USER):
        self.total, self.per_ip, self.per_user = total, per_ip, per_user
        self.counter = 0
        # (uid, camera) -> (connection number, close, client address)
        self.open: dict[tuple[str, str], tuple[int, Callable[[], None], str | None]] = {}

    def open_count(self) -> int:
        return len(self.open)

    def admit(self, uid: str, close_old: Callable[[], None], ip: str | None = None, cam: str = "") -> int:
        key = (uid, cam)
        old = self.open.get(key)
        if old is None:
            if len(self.open) >= self.total:
                raise Refused("busy")
            if sum(1 for k in self.open if k[0] == uid) >= self.per_user:
                raise Refused("busy")
            if ip is not None and sum(1 for o in self.open.values() if o[2] == ip) >= self.per_ip:
                raise Refused("busy")
        self.counter += 1
        self.open[key] = (self.counter, close_old, ip)
        if old is not None:
            old[1]()
        return self.counter

    def release(self, uid: str, n: int, cam: str = "") -> None:
        cur = self.open.get((uid, cam))
        if cur is not None and cur[0] == n:
            del self.open[(uid, cam)]
