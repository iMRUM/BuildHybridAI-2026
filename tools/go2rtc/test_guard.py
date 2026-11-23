"""Tests for tools/go2rtc/guard.py (P73).  python3 -m unittest tools/go2rtc/test_guard.py"""
import asyncio
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import guard  # noqa: E402

FORBIDDEN_BODY = b"origin not allowed by tools/go2rtc/guard.py"
DOWN_BODY = b"go2rtc is not running behind the guard (tools/go2rtc/run.sh)"


class FakeUpstream:
    """Records each request head; answers 200 "ok", or 101 then echoes for an upgrade."""

    def __init__(self):
        self.heads: list[str] = []
        self.bodies: list[bytes] = []
        self.connections = 0

    async def handle(self, reader, writer):
        self.connections += 1
        try:
            while True:
                head = (await reader.readuntil(b"\r\n\r\n")).decode("latin-1")
                self.heads.append(head)
                lower = head.lower()
                length = 0
                for line in lower.split("\r\n"):
                    if line.startswith("content-length:"):
                        length = int(line.split(":", 1)[1])
                body = await reader.readexactly(length) if length else b""
                self.bodies.append(body)
                if "upgrade: websocket" in lower and "/nonexistent" in lower:
                    writer.write(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n")
                    await writer.drain()
                    continue
                if "upgrade: websocket" in lower:
                    writer.write(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n")
                    await writer.drain()
                    while data := await reader.read(65536):
                        writer.write(data)
                        await writer.drain()
                    return
                writer.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok")
                await writer.drain()
                if "connection: close" in lower:
                    return
        except (asyncio.IncompleteReadError, ConnectionError):
            pass
        finally:
            writer.close()


class GuardTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.up = FakeUpstream()
        self.up_server = await asyncio.start_server(self.up.handle, "127.0.0.1", 0)
        self.up_port = self.up_server.sockets[0].getsockname()[1]
        self.guard = await guard.serve("127.0.0.1", 0, "127.0.0.1", self.up_port, guard.allowed_origins(1984, None))
        self.port = self.guard.sockets[0].getsockname()[1]

    async def asyncTearDown(self):
        self.guard.close()
        self.up_server.close()

    async def raw(self, data: bytes, read_until_close=True) -> bytes:
        # Tests write the hub's usual Host; the guard under test listens on a random port.
        data = data.replace(b"Host: localhost:1984", f"Host: localhost:{self.port}".encode())
        r, w = await asyncio.open_connection("127.0.0.1", self.port)
        w.write(data)
        await w.drain()
        out = await asyncio.wait_for(r.read(), 5) if read_until_close else b""
        w.close()
        return out

    async def get(self, origin: str | None = None, method="GET", path="/api", extra="") -> bytes:
        o = f"Origin: {origin}\r\n" if origin else ""
        return await self.raw(f"{method} {path} HTTP/1.1\r\nHost: localhost:1984\r\n{o}{extra}\r\n".encode())

    async def test_foreign_origin_refused_without_contacting_upstream(self):
        res = await self.get("https://evil.example")
        self.assertTrue(res.startswith(b"HTTP/1.1 403"), res)
        self.assertTrue(res.endswith(FORBIDDEN_BODY), res)
        self.assertEqual(self.up.connections, 0)

    async def test_null_and_lookalike_origins_refused(self):
        for o in ["null", "https://hearthguard-2026.web.app.evil.example", "http://localhost:5174"]:
            res = await self.get(o)
            self.assertTrue(res.startswith(b"HTTP/1.1 403"), (o, res))
        res = await self.get("HTTP://LOCALHOST:5173")
        self.assertTrue(res.startswith(b"HTTP/1.1 200"), res)

    async def test_allowed_origin_passes_with_cors_headers(self):
        res = await self.get("https://hearthguard-2026.web.app")
        self.assertTrue(res.startswith(b"HTTP/1.1 200"), res)
        self.assertIn(b"Access-Control-Allow-Origin: https://hearthguard-2026.web.app\r\n", res)
        self.assertIn(b"Vary: Origin\r\n", res)
        self.assertTrue(res.endswith(b"ok"))
        self.assertNotIn("origin:", self.up.heads[0].lower())

    async def test_preflight_answered_locally(self):
        res = await self.get(
            "http://localhost:5173",
            method="OPTIONS",
            path="/api/webrtc",
            extra="Access-Control-Request-Method: POST\r\nAccess-Control-Request-Private-Network: true\r\n",
        )
        self.assertTrue(res.startswith(b"HTTP/1.1 204"), res)
        for h in [
            b"Access-Control-Allow-Origin: http://localhost:5173",
            b"Access-Control-Allow-Methods: GET, POST, OPTIONS",
            b"Access-Control-Allow-Headers: Content-Type",
            b"Access-Control-Allow-Private-Network: true",
            b"Access-Control-Max-Age: 600",
            b"Vary: Origin",
        ]:
            self.assertIn(h + b"\r\n", res)
        self.assertEqual(self.up.connections, 0)

    async def test_no_origin_forwarded(self):
        res = await self.get(None)
        self.assertTrue(res.startswith(b"HTTP/1.1 200"), res)
        self.assertEqual(len(self.up.heads), 1)
        self.assertNotIn(b"Access-Control-Allow-Origin", res)

    async def test_cross_site_request_without_origin_refused(self):
        # <img src>, no-cors fetch and navigations from another site carry no Origin, only Sec-Fetch-Site.
        for site in ["cross-site", "same-site", "Cross-Site"]:
            res = await self.get(None, path="/api/frame.jpeg?src=exec:evil", extra=f"Sec-Fetch-Site: {site}\r\n")
            self.assertTrue(res.startswith(b"HTTP/1.1 403"), (site, res))
        self.assertEqual(self.up.connections, 0)

    async def test_same_origin_or_typed_url_without_origin_forwarded(self):
        # go2rtc's own page at localhost:1984, and a URL typed in the address bar.
        for site in ["same-origin", "none"]:
            res = await self.get(None, extra=f"Sec-Fetch-Site: {site}\r\n")
            self.assertTrue(res.startswith(b"HTTP/1.1 200"), (site, res))

    async def test_foreign_host_refused(self):
        # DNS rebinding: a hostile name resolving to 127.0.0.1 sends no Origin and no Sec-Fetch-*.
        for host in [f"attacker.example:{self.port}", f"0.0.0.0:{self.port}", "localhost:9", None]:
            line = f"Host: {host}\r\n" if host else ""
            res = await self.raw(f"GET /api/frame.jpeg?src=exec:true HTTP/1.1\r\n{line}\r\n".encode())
            self.assertTrue(res.startswith(b"HTTP/1.1 421"), (host, res))
        res = await self.raw(f"GET /api HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\n\r\n".encode())
        self.assertTrue(res.startswith(b"HTTP/1.1 200"), res)
        res = await self.raw(f"GET /api HTTP/1.1\r\nHost: LOCALHOST:{self.port}\r\n\r\n".encode())
        self.assertTrue(res.startswith(b"HTTP/1.1 200"), res)
        self.assertEqual(self.up.connections, 2)

    async def test_failed_upgrade_does_not_pass_a_pipelined_request(self):
        one = b"GET /api/nonexistent HTTP/1.1\r\nHost: localhost:1984\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n"
        two = b"GET /api/streams HTTP/1.1\r\nHost: localhost:1984\r\nOrigin: https://evil.example\r\n\r\n"
        res = await self.raw(one + two)
        self.assertTrue(res.startswith(b"HTTP/1.1 404"), res)
        self.assertEqual(len(self.up.heads), 1, self.up.heads)

    async def test_upgrade_with_a_body_refused(self):
        res = await self.raw(
            b"GET /api/ws HTTP/1.1\r\nHost: localhost:1984\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
            b"Transfer-Encoding: chunked\r\n\r\n0\r\n\r\n"
        )
        self.assertTrue(res.startswith(b"HTTP/1.1 400"), res)
        self.assertEqual(self.up.connections, 0)

    async def test_plain_request_forwarded_with_connection_close(self):
        one = b"GET /api HTTP/1.1\r\nHost: localhost:1984\r\nConnection: keep-alive\r\n\r\n"
        two = b"GET /api/streams HTTP/1.1\r\nHost: localhost:1984\r\nOrigin: https://evil.example\r\n\r\n"
        res = await self.raw(one + two)
        self.assertEqual(len(self.up.heads), 1, self.up.heads)
        self.assertIn("connection: close\r\n", self.up.heads[0].lower())
        self.assertNotIn("keep-alive", self.up.heads[0].lower())
        self.assertNotIn(b"/api/streams", b"".join(h.encode() for h in self.up.heads))
        self.assertEqual(res.count(b"HTTP/1.1 "), 1)

    async def test_websocket_upgrade_pipes_both_ways(self):
        r, w = await asyncio.open_connection("127.0.0.1", self.port)
        w.write(
            f"GET /api/ws?src=fakecam HTTP/1.1\r\nHost: localhost:{self.port}\r\n".encode() + b"Origin: http://localhost:5173\r\n"
            b"Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: x\r\nSec-WebSocket-Version: 13\r\n\r\n"
        )
        await w.drain()
        head = await asyncio.wait_for(r.readuntil(b"\r\n\r\n"), 5)
        self.assertTrue(head.startswith(b"HTTP/1.1 101"), head)
        w.write(b"ping")
        await w.drain()
        self.assertEqual(await asyncio.wait_for(r.readexactly(4), 5), b"ping")
        w.close()
        up = self.up.heads[0].lower()
        self.assertIn("upgrade: websocket", up)
        self.assertIn("connection: upgrade", up)
        self.assertNotIn("origin:", up)

    async def test_post_body_forwarded_intact(self):
        body = bytes(i % 251 for i in range(20_000))
        res = await self.raw(
            b"POST /api/webrtc?src=fakecam HTTP/1.1\r\nHost: localhost:1984\r\nOrigin: http://localhost:5173\r\n"
            + f"Content-Type: application/sdp\r\nContent-Length: {len(body)}\r\n\r\n".encode()
            + body
        )
        self.assertTrue(res.startswith(b"HTTP/1.1 200"), res[:80])
        self.assertEqual(self.up.bodies[0], body)

    async def test_upstream_down_gives_502(self):
        self.up_server.close()
        await self.up_server.wait_closed()
        res = await self.get("http://localhost:5173")
        self.assertTrue(res.startswith(b"HTTP/1.1 502"), res)
        self.assertTrue(res.endswith(DOWN_BODY), res)

    async def test_oversized_head_rejected(self):
        res = await self.raw(b"GET /api HTTP/1.1\r\nHost: x\r\nX-Big: " + b"a" * 70_000 + b"\r\n\r\n")
        self.assertTrue(res.startswith(b"HTTP/1.1 431"), res[:80])
        self.assertEqual(self.up.connections, 0)

    def test_env_adds_origins(self):
        got = guard.allowed_origins(1984, "https://a.example, https://B.example")
        for o in [
            "https://a.example",
            "https://b.example",
            "http://localhost:5173",
            "http://localhost:5177",
            "http://127.0.0.1:5173",
            "http://127.0.0.1:5177",
            "https://hearthguard-2026.web.app",
            "https://hearthguard-2026.firebaseapp.com",
            "http://localhost:1984",
            "http://127.0.0.1:1984",
        ]:
            self.assertIn(o, got)


if __name__ == "__main__":
    unittest.main()
