"""Origin guard in front of go2rtc's API (P73).

go2rtc 1.9.15 can only allow every web origin (api.origin "*") or none, so this small proxy owns
127.0.0.1:1984 and lets through only the hub's own pages (and local tools that send no Origin).
It answers CORS preflights itself, removes Origin before forwarding (so go2rtc's own same-host
WebSocket check passes), and carries exactly one checked request per connection.

    python3 -I guard.py [--listen 127.0.0.1:1984] [--upstream 127.0.0.1:11984]
    GO2RTC_ALLOWED_ORIGINS=https://my.example,http://localhost:3000  (optional extra origins)

Hosted mode (P86, the stream relay VM behind Caddy): GUARD_HOSTED=1 GUARD_PUBLIC_HOST=<name>.
Only the hub's hosted origins, only the /api/ws WebSocket, a Firebase ID token in `token`, a public
stream URL in `src`, one socket per user and a total cap (hosted.py). Refusals are sent as one
go2rtc-style WebSocket message {"type":"error","value":"hg:<code>"}, since a browser cannot read
the status of a refused WebSocket. Nothing about the stream or the token is logged.
"""
import argparse
import asyncio
import base64
import hashlib
import os
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Awaitable, Callable
from urllib.parse import parse_qs, quote, urlsplit

HEAD_LIMIT = 64 * 1024
HEAD_TIMEOUT_S = 10
DEFAULT_ORIGINS = [
    "http://localhost:5173",
    "http://localhost:5177",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5177",
    "https://hearthguard-2026.web.app",
    "https://hearthguard-2026.firebaseapp.com",
]
FORBIDDEN_BODY = b"origin not allowed by tools/go2rtc/guard.py"
DOWN_BODY = b"go2rtc is not running behind the guard (tools/go2rtc/run.sh)"


def allowed_origins(port: int, extra: str | None) -> set[str]:
    out = {o.lower() for o in DEFAULT_ORIGINS}
    out |= {f"http://localhost:{port}", f"http://127.0.0.1:{port}"}
    out |= {o.strip().lower() for o in (extra or "").split(",") if o.strip()}
    return out


def _response(status: str, body: bytes = b"", headers: list[str] | None = None) -> bytes:
    lines = [f"HTTP/1.1 {status}", f"Content-Length: {len(body)}", "Connection: close", *(headers or [])]
    return ("\r\n".join(lines) + "\r\n\r\n").encode("latin-1") + body


def _cors(origin: str) -> list[str]:
    return [f"Access-Control-Allow-Origin: {origin}", "Vary: Origin"]


async def _pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
    except (ConnectionError, asyncio.CancelledError):
        pass
    finally:
        try:
            writer.write_eof()
        except (OSError, RuntimeError):
            pass


WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def ws_accept(key: str) -> str:
    return base64.b64encode(hashlib.sha1((key + WS_GUID).encode("latin-1")).digest()).decode()


def ws_error_frame(code: str) -> bytes:
    """One unmasked text frame carrying go2rtc's error message shape, with an hg: code."""
    body = ('{"type":"error","value":"hg:%s"}' % code).encode()
    if len(body) < 126:
        return bytes([0x81, len(body)]) + body
    return bytes([0x81, 126]) + len(body).to_bytes(2, "big") + body


WS_CLOSE = bytes([0x88, 0x00])


def _hosted_module():
    """hosted.py sits next to this file; `python3 -I` leaves this directory off sys.path."""
    here = str(Path(__file__).resolve().parent)
    if here not in sys.path:
        sys.path.insert(0, here)
    import hosted

    return hosted


@dataclass
class HostedPolicy:
    verify: Callable[[Any], Awaitable[str]]  # token -> uid, or raises hosted.Refused
    resolve: Callable[[str], Awaitable[list[str]]]
    limits: Any  # hosted.Limits
    public_host: str


class Guard:
    def __init__(self, up_host: str, up_port: int, allowed: set[str], hosted: HostedPolicy | None = None):
        self.up_host, self.up_port, self.allowed = up_host, up_port, allowed
        self.hosted = hosted
        # Filled in once the listening port is known. Any other Host (a DNS-rebinding name that
        # resolves to 127.0.0.1, or 0.0.0.0) is refused: such pages send no Origin and no Sec-Fetch-*.
        self.hosts: set[str] = set()

    async def handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            await self._handle(reader, writer)
        except (ConnectionError, asyncio.IncompleteReadError):
            pass
        finally:
            writer.close()

    async def _handle(self, reader, writer) -> None:
        try:
            raw = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), HEAD_TIMEOUT_S)
        except asyncio.LimitOverrunError:
            writer.write(_response("431 Request Header Fields Too Large"))
            await writer.drain()
            return
        except (asyncio.TimeoutError, asyncio.IncompleteReadError):
            return
        lines = raw.decode("latin-1").split("\r\n")[:-2]
        if not lines or len(lines[0].split(" ")) != 3:
            writer.write(_response("400 Bad Request"))
            await writer.drain()
            return
        request_line, headers = lines[0], lines[1:]
        method, path = request_line.split(" ")[:2]
        fields = {}
        for h in headers:
            name, _, value = h.partition(":")
            fields[name.strip().lower()] = value.strip()
        if self.hosted is not None:
            await _hosted_handle(self, method, path, headers, fields, reader, writer)
            return
        host = fields.get("host", "").lower()
        if host not in self.hosts:
            print(f"refused host={host or '(none)'} path={path}", file=sys.stderr, flush=True)
            writer.write(_response("421 Misdirected Request", b"use http://localhost:<port> for go2rtc"))
            await writer.drain()
            return
        origin = fields.get("origin")
        site = fields.get("sec-fetch-site", "").lower()
        if origin is None and site in ("cross-site", "same-site"):
            # A browser request from another site that carries no Origin (<img src>, no-cors fetch,
            # a navigation): GETs such as /api/frame.jpeg?src=exec:… would still create sources.
            print(f"refused sec-fetch-site={site} path={path}", file=sys.stderr, flush=True)
            writer.write(_response("403 Forbidden", FORBIDDEN_BODY))
            await writer.drain()
            return
        if origin is not None:
            origin = origin.lower()
            if origin not in self.allowed:
                print(f"refused origin={origin} path={path}", file=sys.stderr, flush=True)
                writer.write(_response("403 Forbidden", FORBIDDEN_BODY))
                await writer.drain()
                return
            if method == "OPTIONS":
                writer.write(
                    _response(
                        "204 No Content",
                        headers=[
                            f"Access-Control-Allow-Origin: {origin}",
                            "Access-Control-Allow-Methods: GET, POST, OPTIONS",
                            "Access-Control-Allow-Headers: Content-Type",
                            "Access-Control-Allow-Private-Network: true",
                            "Access-Control-Max-Age: 600",
                            "Vary: Origin",
                        ],
                    )
                )
                await writer.drain()
                return
        upgrade = "websocket" in fields.get("upgrade", "").lower()
        if upgrade and ("transfer-encoding" in fields or fields.get("content-length", "0") != "0"):
            writer.write(_response("400 Bad Request"))
            await writer.drain()
            return
        if "transfer-encoding" in fields:
            writer.write(_response("411 Length Required"))
            await writer.drain()
            return
        try:
            length = int(fields.get("content-length", "0"))
        except ValueError:
            writer.write(_response("400 Bad Request"))
            await writer.drain()
            return

        dropped = {"origin"} if upgrade else {"origin", "connection"}
        keep = [h for h in headers if h.partition(":")[0].strip().lower() not in dropped]
        if not upgrade:
            keep.append("Connection: close")
        try:
            up_r, up_w = await asyncio.open_connection(self.up_host, self.up_port, limit=HEAD_LIMIT)
        except OSError:
            writer.write(_response("502 Bad Gateway", DOWN_BODY, _cors(origin) if origin else None))
            await writer.drain()
            return
        try:
            up_w.write(("\r\n".join([request_line, *keep]) + "\r\n\r\n").encode("latin-1"))
            if length:
                up_w.write(await reader.readexactly(length))
            await up_w.drain()
            resp = await up_r.readuntil(b"\r\n\r\n")
            if origin:
                resp = resp[:-2] + "\r\n".join(_cors(origin)).encode("latin-1") + b"\r\n\r\n"
            writer.write(resp)
            await writer.drain()
            if upgrade and resp.startswith(b"HTTP/1.1 101"):
                # A WebSocket: one long-lived exchange, checked once at the upgrade.
                await asyncio.gather(_pipe(reader, up_w), _pipe(up_r, writer))
            elif upgrade:
                # go2rtc refused the upgrade and keeps its side open: relay just this response, then
                # close, so nothing pipelined after it reaches go2rtc unchecked.
                size = 0
                for line in resp.decode("latin-1").split("\r\n"):
                    name, _, value = line.partition(":")
                    if name.strip().lower() == "content-length" and value.strip().isdigit():
                        size = int(value.strip())
                if size:
                    writer.write(await asyncio.wait_for(up_r.readexactly(min(size, HEAD_LIMIT)), HEAD_TIMEOUT_S))
                    await writer.drain()
            else:
                # Plain HTTP, or an upgrade go2rtc refused: never read past this request, so nothing
                # unchecked reaches go2rtc on this connection.
                await _pipe(up_r, writer)
        finally:
            up_w.close()


async def _hosted_handle(g: "Guard", method, path, headers, fields, reader, writer) -> None:
    pol = g.hosted
    hosted = _hosted_module()

    async def reply(status: str, body: bytes = b"") -> None:
        writer.write(_response(status, body))
        await writer.drain()

    if fields.get("host", "").lower() != pol.public_host:
        return await reply("421 Misdirected Request")
    if (fields.get("origin") or "").lower() not in g.allowed:
        print("refused hosted: origin", file=sys.stderr, flush=True)
        return await reply("403 Forbidden", FORBIDDEN_BODY)
    url = urlsplit(path)
    upgrade = "websocket" in fields.get("upgrade", "").lower()
    if method != "GET" or url.path != "/api/ws" or not upgrade or "content-length" in fields or "transfer-encoding" in fields:
        return await reply("404 Not Found")
    key = fields.get("sec-websocket-key", "")
    if not key:
        return await reply("400 Bad Request")
    q = parse_qs(url.query)
    token = (q.get("token") or [None])[0]
    src = (q.get("src") or [""])[0]

    conn: dict = {}

    def close_this() -> None:
        writer.close()
        if "up_w" in conn:
            conn["up_w"].close()

    try:
        uid = await pol.verify(token)
        await hosted.check_src(src, pol.resolve)
        # Only Caddy reaches this port, and it sets X-Forwarded-For to the client's address
        # (the last entry is the one Caddy added).
        ip = (fields.get("x-forwarded-for") or "").split(",")[-1].strip() or None
        # The hub names each camera hg-<doc id>; it only keys the per-camera limit, never go2rtc.
        cam = (q.get("name") or [""])[0]
        cam = cam if len(cam) <= 64 and cam.replace("-", "").replace("_", "").isalnum() else ""
        n = pol.limits.admit(uid, close_this, ip=ip, cam=cam)
    except hosted.Refused as e:
        print(f"refused hosted: {e.code}", file=sys.stderr, flush=True)
        writer.write(
            (
                "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                f"Sec-WebSocket-Accept: {ws_accept(key)}\r\n\r\n"
            ).encode("latin-1")
            + ws_error_frame(e.code)
            + WS_CLOSE
        )
        await writer.drain()
        return

    name = f"u-{uid}-{n}"
    try:
        request_line = f"GET /api/ws?src={quote(src, safe='')}&name={quote(name, safe='')} HTTP/1.1"
        keep = [h for h in headers if h.partition(":")[0].strip().lower() != "origin"]
        try:
            up_r, up_w = await asyncio.open_connection(g.up_host, g.up_port, limit=HEAD_LIMIT)
        except OSError:
            return await reply("502 Bad Gateway", DOWN_BODY)
        conn["up_w"] = up_w
        try:
            up_w.write(("\r\n".join([request_line, *keep]) + "\r\n\r\n").encode("latin-1"))
            await up_w.drain()
            resp = await up_r.readuntil(b"\r\n\r\n")
            writer.write(resp)
            await writer.drain()
            if resp.startswith(b"HTTP/1.1 101"):
                await asyncio.gather(_pipe(reader, up_w), _pipe(up_r, writer))
        finally:
            up_w.close()
    finally:
        pol.limits.release(uid, n, cam)
        await _delete_stream(g.up_host, g.up_port, name)


async def _delete_stream(host: str, port: int, name: str) -> None:
    """Drop the per-connection stream from go2rtc, so the camera connection does not linger."""
    try:
        r, w = await asyncio.open_connection(host, port)
        w.write(
            f"DELETE /api/streams?src={quote(name, safe='')} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
            "Content-Length: 0\r\nConnection: close\r\n\r\n".encode("latin-1")
        )
        await w.drain()
        await asyncio.wait_for(r.read(), HEAD_TIMEOUT_S)
        w.close()
    except (OSError, asyncio.TimeoutError):
        pass


async def serve(
    listen_host: str, listen_port: int, up_host: str, up_port: int, allowed: set[str], hosted: HostedPolicy | None = None
):
    g = Guard(up_host, up_port, allowed, hosted)
    server = await asyncio.start_server(g.handle, listen_host, listen_port, limit=HEAD_LIMIT)
    port = server.sockets[0].getsockname()[1]
    g.hosts = {f"localhost:{port}", f"127.0.0.1:{port}"}
    return server


def hosted_policy_from_env() -> HostedPolicy:
    hosted = _hosted_module()
    cache = hosted.KeyCache()

    async def verify(token):
        try:
            keys = await cache.get()
        except Exception:
            raise hosted.Refused("unauthenticated")
        return hosted.verify_token(token, keys, time.time())

    public_host = os.environ.get("GUARD_PUBLIC_HOST", "").strip().lower()
    if not public_host:
        raise SystemExit("GUARD_PUBLIC_HOST is required in hosted mode")
    return HostedPolicy(verify=verify, resolve=hosted.system_resolve, limits=hosted.Limits(), public_host=public_host)


def _hostport(s: str) -> tuple[str, int]:
    host, _, port = s.rpartition(":")
    return host, int(port)


def main(argv=None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--listen", default="127.0.0.1:1984")
    ap.add_argument("--upstream", default="127.0.0.1:11984")
    args = ap.parse_args(argv)
    lh, lp = _hostport(args.listen)
    uh, up = _hostport(args.upstream)
    policy = None
    if os.environ.get("GUARD_HOSTED") == "1":
        policy = hosted_policy_from_env()
        allowed = set(_hosted_module().HOSTED_ORIGINS)
    else:
        allowed = allowed_origins(lp, os.environ.get("GO2RTC_ALLOWED_ORIGINS"))

    async def run():
        server = await serve(lh, lp, uh, up, allowed, hosted=policy)
        print(f"guard listening on {lh}:{lp} -> go2rtc {uh}:{up}; allowed origins: {', '.join(sorted(allowed))}", flush=True)
        async with server:
            await server.serve_forever()

    try:
        asyncio.run(run())
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
