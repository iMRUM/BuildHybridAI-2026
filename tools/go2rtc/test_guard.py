"""Tests for tools/go2rtc/guard.py (P73).  python3 -m unittest tools/go2rtc/test_guard.py"""
import asyncio
import io
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import guard  # noqa: E402
import hosted  # noqa: E402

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


PUB = "relay.test"
WEB = "https://hearthguard-2026.web.app"


async def fake_verify(token):
    users = {"good": "uid1", "good2": "uid2", "good3": "uid3", "good4": "uid4"}
    if token not in users:
        raise hosted.Refused("unauthenticated")
    return users[token]


async def fake_resolve(host):
    return {"cam.example": ["93.184.216.34"], "inside.example": ["10.0.0.9"]}[host]


def ws_head(query: str, origin: str | None = WEB, host: str = PUB, path="/api/ws", method="GET") -> bytes:
    o = f"Origin: {origin}\r\n" if origin else ""
    return (
        f"{method} {path}?{query} HTTP/1.1\r\nHost: {host}\r\n{o}Upgrade: websocket\r\nConnection: Upgrade\r\n"
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n"
    ).encode()


SRC = "rtsp%3A%2F%2Fcam.example%2Flive%3Ftoken%3Dsecret"


class HostedGuardTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.up = FakeUpstream()
        self.up_server = await asyncio.start_server(self.up.handle, "127.0.0.1", 0)
        self.up_port = self.up_server.sockets[0].getsockname()[1]
        self.limits = hosted.Limits()
        policy = guard.HostedPolicy(verify=fake_verify, resolve=fake_resolve, limits=self.limits, public_host=PUB)
        self.guard = await guard.serve("127.0.0.1", 0, "127.0.0.1", self.up_port, set(hosted.HOSTED_ORIGINS), hosted=policy)
        self.port = self.guard.sockets[0].getsockname()[1]
        self.err = io.StringIO()
        self._old_err, sys.stderr = sys.stderr, self.err

    async def asyncTearDown(self):
        sys.stderr = self._old_err
        self.guard.close()
        self.up_server.close()

    async def send(self, data: bytes, until_close=True):
        r, w = await asyncio.open_connection("127.0.0.1", self.port)
        w.write(data)
        await w.drain()
        if until_close:
            out = await asyncio.wait_for(r.read(), 5)
            w.close()
            return out
        return r, w

    def refused_with(self, res: bytes, code: str):
        self.assertTrue(res.startswith(b"HTTP/1.1 101"), res)
        self.assertIn(b"Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=", res)
        self.assertIn(('{"type":"error","value":"hg:%s"}' % code).encode(), res)
        self.assertEqual(self.up.heads, [])

    async def test_wrong_host_origin_and_path(self):
        res = await self.send(ws_head(f"src={SRC}&token=good", host="localhost:1984"))
        self.assertTrue(res.startswith(b"HTTP/1.1 421"), res)
        for origin in ["https://evil.example", None, "http://localhost:5173"]:
            res = await self.send(ws_head(f"src={SRC}&token=good", origin=origin))
            self.assertTrue(res.startswith(b"HTTP/1.1 403"), (origin, res))
        for method, path in [("GET", "/api/streams"), ("POST", "/api/webrtc"), ("GET", "/api/frame.jpeg"), ("DELETE", "/api/streams")]:
            res = await self.send(ws_head(f"src={SRC}&token=good", path=path, method=method))
            self.assertTrue(res.startswith(b"HTTP/1.1 404"), (path, res))
        self.assertEqual(self.up.heads, [])

    async def test_refusals_are_websocket_error_messages(self):
        self.refused_with(await self.send(ws_head(f"src={SRC}")), "unauthenticated")
        self.refused_with(await self.send(ws_head(f"src={SRC}&token=bad")), "unauthenticated")
        self.refused_with(await self.send(ws_head("src=rtsp%3A%2F%2F10.0.0.5%2Fx&token=good")), "private")
        self.refused_with(await self.send(ws_head("src=rtsp%3A%2F%2Finside.example%2Fx&token=good")), "private")
        self.refused_with(await self.send(ws_head("src=exec%3Als&token=good")), "bad-src")
        self.refused_with(await self.send(ws_head("token=good")), "bad-src")

    async def test_busy_when_full(self):
        for i in range(hosted.MAX_TOTAL):
            self.limits.admit(f"other{i}", lambda: None)
        self.refused_with(await self.send(ws_head(f"src={SRC}&token=good")), "busy")

    async def upstream_head(self, n=1):
        for _ in range(200):
            if len(self.up.heads) >= n:
                return self.up.heads[n - 1]
            await asyncio.sleep(0.01)
        self.fail(f"upstream saw {len(self.up.heads)} requests")

    async def test_forwards_src_with_own_name_and_no_token(self):
        r, w = await self.send(ws_head(f"src={SRC}&name=someone-else&token=good"), until_close=False)
        resp = await asyncio.wait_for(r.readuntil(b"\r\n\r\n"), 5)
        self.assertTrue(resp.startswith(b"HTTP/1.1 101"), resp)
        head = await self.upstream_head()
        first = head.split("\r\n")[0]
        self.assertEqual(first, f"GET /api/ws?src={SRC}&name=u-uid1-1 HTTP/1.1")
        self.assertNotIn("token=good", head)
        self.assertNotIn("someone-else", head)
        w.write(b"ping")
        await w.drain()
        self.assertEqual(await asyncio.wait_for(r.readexactly(4), 5), b"ping")
        w.close()
        delete = await self.upstream_head(2)
        self.assertTrue(delete.startswith("DELETE /api/streams?src=u-uid1-1 HTTP/1.1"), delete)
        self.assertNotIn("cam.example", self.err.getvalue())
        self.assertNotIn("good", self.err.getvalue())

    async def test_second_socket_replaces_first(self):
        r1, w1 = await self.send(ws_head(f"src={SRC}&token=good"), until_close=False)
        await asyncio.wait_for(r1.readuntil(b"\r\n\r\n"), 5)
        await self.upstream_head()
        r2, w2 = await self.send(ws_head(f"src={SRC}&token=good"), until_close=False)
        resp = await asyncio.wait_for(r2.readuntil(b"\r\n\r\n"), 5)
        self.assertTrue(resp.startswith(b"HTTP/1.1 101"), resp)
        self.assertEqual(await asyncio.wait_for(r1.read(), 5), b"")  # the first socket was closed
        heads = [h.split("\r\n")[0] for h in self.up.heads]
        self.assertIn(f"GET /api/ws?src={SRC}&name=u-uid1-2 HTTP/1.1", heads)
        self.assertEqual(self.limits.open_count(), 1)
        w2.close()
        w1.close()

    async def test_two_cameras_of_one_user_both_stay_open(self):
        r1, w1 = await self.send(ws_head(f"src={SRC}&name=hg-a&token=good"), until_close=False)
        await asyncio.wait_for(r1.readuntil(b"\r\n\r\n"), 5)
        await self.upstream_head()
        r2, w2 = await self.send(ws_head(f"src={SRC}&name=hg-b&token=good"), until_close=False)
        await asyncio.wait_for(r2.readuntil(b"\r\n\r\n"), 5)
        await self.upstream_head(2)
        w1.write(b"ping")
        await w1.drain()
        self.assertEqual(await asyncio.wait_for(r1.readexactly(4), 5), b"ping")  # the first is still up
        self.assertEqual(self.limits.open_count(), 2)
        w1.close()
        w2.close()

    async def test_per_ip_cap_uses_caddys_client_address(self):
        def head(token, ip):
            return ws_head(f"src={SRC}&token={token}").replace(b"\r\n\r\n", f"\r\nX-Forwarded-For: {ip}\r\n\r\n".encode(), 1)

        conns = []
        for t in ["good", "good2", "good3"]:
            r, w = await self.send(head(t, "203.0.113.7"), until_close=False)
            self.assertTrue((await asyncio.wait_for(r.readuntil(b"\r\n\r\n"), 5)).startswith(b"HTTP/1.1 101"))
            conns.append(w)
        res = await self.send(head("good4", "203.0.113.7"))
        self.assertIn(b"hg:busy", res)
        r, w = await self.send(head("good4", "198.51.100.1"), until_close=False)
        self.assertTrue((await asyncio.wait_for(r.readuntil(b"\r\n\r\n"), 5)).startswith(b"HTTP/1.1 101"))
        conns.append(w)
        for w in conns:
            w.close()

    def test_ws_error_frame(self):
        f = guard.ws_error_frame("busy")
        body = b'{"type":"error","value":"hg:busy"}'
        self.assertEqual(f, bytes([0x81, len(body)]) + body)


if __name__ == "__main__":
    unittest.main()
