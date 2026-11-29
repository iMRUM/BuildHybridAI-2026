"""Tests for tools/go2rtc/hosted.py (P86).  python3 -m unittest tools/go2rtc/test_hosted.py"""
import datetime
import sys
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import hosted  # noqa: E402
from hosted import Limits, Refused, check_src, verify_token  # noqa: E402


def resolver(table):
    async def resolve(host):
        if host not in table:
            raise OSError("no such host")
        return table[host]

    return resolve


PUBLIC = resolver({"cam.example": ["93.184.216.34"], "rtsp.rtsplink.com": ["15.204.67.125"]})


class CheckSrcTest(unittest.IsolatedAsyncioTestCase):
    async def assertRefused(self, src, code, resolve=PUBLIC):
        with self.assertRaises(Refused) as cm:
            await check_src(src, resolve)
        self.assertEqual(cm.exception.code, code)

    async def test_public_stream_passes(self):
        await check_src("rtsp://cam.example/x", PUBLIC)
        await check_src("rtsp://user:pw@rtsp.rtsplink.com:554/live/people?token=abc", PUBLIC)
        await check_src("rtsp://93.184.216.34/x", PUBLIC)

    async def test_bad_schemes(self):
        for src in ["exec:ls", "ffmpeg:rtsp://cam.example/b", "file:///etc/passwd", "rtsp://", "echo:hi", "", "webrtc:http://cam.example/"]:
            await self.assertRefused(src, "bad-src")

    async def test_private_literals(self):
        for src in [
            "rtsp://10.0.0.5/x",
            "rtsp://[fd00::1]/x",
            "rtsp://[::1]/",
            "http://169.254.169.254/",
            "rtsp://100.64.1.1/",
            "rtsp://127.0.0.1:8554/x",
            "rtsp://192.168.1.50/s",
            "rtsp://0.0.0.0/",
            "rtsp://[::ffff:10.0.0.1]/",
        ]:
            await self.assertRefused(src, "private")

    async def test_metadata_name(self):
        await self.assertRefused("rtsp://metadata.google.internal/", "private", resolver({"metadata.google.internal": ["169.254.169.254"]}))
        await self.assertRefused("rtsp://metadata.google.internal/", "private", resolver({}))

    async def test_name_resolving_private(self):
        await self.assertRefused("rtsp://127.0.0.1.nip.io/x", "private", resolver({"127.0.0.1.nip.io": ["127.0.0.1"]}))
        await self.assertRefused("rtsp://mixed.example/x", "private", resolver({"mixed.example": ["93.184.216.34", "10.0.0.1"]}))

    async def test_unresolvable_is_bad_src(self):
        await self.assertRefused("rtsp://nope.example/x", "bad-src", resolver({}))


def _keypair():
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "test")])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(1)
        .not_valid_before(now - datetime.timedelta(days=1))
        .not_valid_after(now + datetime.timedelta(days=1))
        .sign(key, hashes.SHA256())
    )
    pem_key = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    return pem_key, cert.public_bytes(serialization.Encoding.PEM).decode()


class VerifyTokenTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.key, cls.cert = _keypair()
        cls.other_key, _ = _keypair()
        cls.keys = {"k1": cls.cert}

    def token(self, kid="k1", key=None, **over):
        import jwt

        now = int(time.time())
        claims = {
            "aud": hosted.PROJECT,
            "iss": f"https://securetoken.google.com/{hosted.PROJECT}",
            "sub": "uid1",
            "iat": now - 10,
            "exp": now + 3600,
        }
        claims.update(over)
        claims = {k: v for k, v in claims.items() if v is not None}
        return jwt.encode(claims, key or self.key, algorithm="RS256", headers={"kid": kid})

    def assertUnauth(self, token):
        with self.assertRaises(Refused) as cm:
            verify_token(token, self.keys, time.time())
        self.assertEqual(cm.exception.code, "unauthenticated")

    def test_valid(self):
        self.assertEqual(verify_token(self.token(), self.keys, time.time()), "uid1")

    def test_refusals(self):
        self.assertUnauth(None)
        self.assertUnauth("")
        self.assertUnauth("not.a.jwt")
        self.assertUnauth(self.token(exp=int(time.time()) - 60))
        self.assertUnauth(self.token(aud="other-project"))
        self.assertUnauth(self.token(iss="https://securetoken.google.com/other"))
        self.assertUnauth(self.token(kid="k2"))
        self.assertUnauth(self.token(sub=""))
        self.assertUnauth(self.token(sub=None))
        self.assertUnauth(self.token(key=self.other_key))
        t = self.token()
        self.assertUnauth(t[:-4] + ("AAAA" if not t.endswith("AAAA") else "BBBB"))


class LimitsTest(unittest.TestCase):
    def test_same_user_replaces(self):
        lim = Limits()
        closed = []
        n1 = lim.admit("u", lambda: closed.append(1))
        n2 = lim.admit("u", lambda: closed.append(2))
        self.assertEqual(closed, [1])
        self.assertGreater(n2, n1)
        lim.release("u", n1)  # the replaced socket finishing must not free the newer one
        n3 = lim.admit("u", lambda: closed.append(3))
        self.assertEqual(closed, [1, 2])
        self.assertGreater(n3, n2)

    def test_total_cap(self):
        lim = Limits()
        ns = [lim.admit(f"u{i}", lambda: None) for i in range(hosted.MAX_TOTAL)]
        with self.assertRaises(Refused) as cm:
            lim.admit("extra", lambda: None)
        self.assertEqual(cm.exception.code, "busy")
        # a user already holding a slot may still replace it at the cap
        lim.admit("u0", lambda: None)
        lim.release("u1", ns[1])
        lim.admit("extra", lambda: None)

    def test_cameras_of_one_user_play_side_by_side(self):
        lim = Limits()
        closed = []
        lim.admit("u", lambda: closed.append("a"), cam="hg-a")
        lim.admit("u", lambda: closed.append("b"), cam="hg-b")
        self.assertEqual(closed, [])  # two cameras: both stay open
        lim.admit("u", lambda: closed.append("a2"), cam="hg-a")
        self.assertEqual(closed, ["a"])  # the same camera again (a reload) replaces its old socket
        lim.admit("u", lambda: None, cam="hg-c")
        with self.assertRaises(Refused) as cm:
            lim.admit("u", lambda: None, cam="hg-d")
        self.assertEqual(cm.exception.code, "busy")
        self.assertEqual(hosted.MAX_PER_USER, 3)

    def test_per_ip_cap(self):
        # Free anonymous sign-ins give new uids; one address must not hold the whole relay.
        lim = Limits()
        ns = [lim.admit(f"anon{i}", lambda: None, ip="203.0.113.7") for i in range(hosted.MAX_PER_IP)]
        with self.assertRaises(Refused) as cm:
            lim.admit("anon-extra", lambda: None, ip="203.0.113.7")
        self.assertEqual(cm.exception.code, "busy")
        lim.admit("someone", lambda: None, ip="198.51.100.1")  # other addresses unaffected
        lim.admit("anon0", lambda: None, ip="203.0.113.7")  # replacing your own socket is fine at the cap
        lim.release("anon1", ns[1])
        lim.admit("anon-extra", lambda: None, ip="203.0.113.7")

    def test_release_frees(self):
        lim = Limits()
        n = lim.admit("u", lambda: None)
        lim.release("u", n)
        self.assertEqual(lim.open_count(), 0)


if __name__ == "__main__":
    unittest.main()
