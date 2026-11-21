"""Tests for the label review server (P45): python3 -m unittest tools/clipgen/review/test_server.py"""
import json, sys, tempfile, threading, unittest, urllib.error, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import server  # noqa: E402

LAB = {"smoke-alarm": True, "baby-crying": False, "glass-breaking": False, "call-for-help": False}


def queue(*clips):
    return {"clips": [{"id": i, "file": f"audio/{i}.mp3", "kind": "audio", "batch": "audio", "prompt": "p",
                       "labels": lab, "room": "Kitchen"} for i, lab in clips]}


class ReviewServer(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        (self.dir / "clips" / "audio").mkdir(parents=True)
        (self.dir / "clips" / "audio" / "a.mp3").write_bytes(bytes(range(256)) * 4)
        (self.dir / "index.html").write_text("<html>review</html>")
        (self.dir / "server.py").write_text("secret")
        self.write_queue(queue(("a", LAB), ("b", LAB)))
        self.srv = server.make_server(self.dir, "127.0.0.1", 0)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.srv.server_address[1]}"

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()

    def write_queue(self, q):
        (self.dir / "queue.json").write_text(json.dumps(q))

    def get(self, path, headers=None):
        req = urllib.request.Request(self.base + path, headers=headers or {})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.read(), dict(r.headers)
        except urllib.error.HTTPError as e:
            return e.code, e.read(), dict(e.headers)

    def post(self, body):
        req = urllib.request.Request(self.base + "/api/review", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def clips(self):
        return {c["id"]: c for c in json.loads(self.get("/api/queue")[1])["clips"]}

    def test_get_queue(self):
        c = self.clips()
        self.assertEqual(sorted(c), ["a", "b"])
        self.assertNotIn("verdict", c["a"])

    def test_index_served(self):
        self.assertEqual(self.get("/")[1], b"<html>review</html>")

    def test_post_keep_persists(self):
        st, rec = self.post({"id": "a", "verdict": "keep", "note": "ok", "labels": LAB})
        self.assertEqual(st, 200)
        self.assertEqual(rec["verdict"], "keep")
        disk = json.loads((self.dir / "review.json").read_text())
        self.assertEqual(disk["a"]["verdict"], "keep")
        self.assertEqual(disk["a"]["labels"], LAB)
        self.assertEqual(self.clips()["a"]["verdict"]["verdict"], "keep")

    def test_unknown_id_400(self):
        self.assertEqual(self.post({"id": "zzz", "verdict": "keep", "labels": LAB})[0], 400)

    def test_bad_verdict_400(self):
        self.assertEqual(self.post({"id": "a", "verdict": "maybe", "labels": LAB})[0], 400)

    def test_concurrent_posts(self):
        ids = [f"c{i}" for i in range(20)]
        self.write_queue(queue(*[(i, LAB) for i in ids]))
        ts = [threading.Thread(target=self.post, args=({"id": i, "verdict": "wrong", "note": "", "labels": LAB},))
              for i in ids]
        [t.start() for t in ts]
        [t.join() for t in ts]
        disk = json.loads((self.dir / "review.json").read_text())
        self.assertEqual(sorted(disk), sorted(ids))

    def test_verdicts_survive_new_queue(self):
        self.post({"id": "a", "verdict": "keep", "note": "", "labels": LAB})
        self.write_queue(queue(("a", LAB), ("b", LAB), ("n", LAB)))
        c = self.clips()
        self.assertEqual(c["a"]["verdict"]["verdict"], "keep")
        self.assertIn("n", c)

    def test_relabel_reopens(self):
        self.post({"id": "a", "verdict": "wrong", "note": "it's a microwave", "labels": LAB})
        new = dict(LAB, **{"smoke-alarm": False})
        self.write_queue(queue(("a", new), ("b", LAB)))
        c = self.clips()
        self.assertNotIn("verdict", c["a"])
        self.assertEqual(c["a"]["previous"]["note"], "it's a microwave")
        self.assertEqual(self.post({"id": "a", "verdict": "keep", "note": "", "labels": LAB})[0], 409)
        self.assertEqual(self.post({"id": "a", "verdict": "keep", "note": "", "labels": new})[0], 200)

    def test_range_request_206(self):
        st, body, h = self.get("/clips/audio/a.mp3", {"Range": "bytes=10-19"})
        self.assertEqual(st, 206)
        self.assertEqual(body, bytes(range(10, 20)))
        self.assertEqual(h["Content-Range"], "bytes 10-19/1024")
        self.assertEqual(h["Content-Type"], "audio/mpeg")

    def test_path_traversal_404(self):
        self.assertEqual(self.get("/clips/../server.py")[0], 404)
        self.assertEqual(self.get("/clips/%2e%2e/server.py")[0], 404)


if __name__ == "__main__":
    unittest.main()
