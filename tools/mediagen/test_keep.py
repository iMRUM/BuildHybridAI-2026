"""Tests for tools/mediagen/keep.py.
    python3 -m unittest tools/mediagen/test_keep.py -v
"""
import json, os, subprocess, sys, tempfile, unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "keep.py"


class KeepTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = Path(self.tmp.name)
        self.out, self.assets, self.prompts = d / "out", d / "assets", d / "prompts.json"
        self.out.mkdir()
        self.prompts.write_text(json.dumps({
            "negativePrompt": "text, logos", "musicNegativePrompt": "vocals",
            "entries": [
                {"name": "v1", "kind": "video", "prompt": "an empty lamp-lit room", "seed": 1},
                {"name": "m1", "kind": "music", "prompt": "calm piano", "seed": 2},
                {"name": "gone", "kind": "music", "prompt": "never generated", "seed": 3},
            ]}))
        (self.out / "v1.mp4").write_bytes(b"video")
        (self.out / "m1.mp3").write_bytes(b"music")

    def tearDown(self):
        self.tmp.cleanup()

    def keep(self, *names):
        env = dict(os.environ, MEDIAGEN_OUT=str(self.out), MEDIAGEN_ASSETS=str(self.assets),
                   MEDIAGEN_PROMPTS=str(self.prompts))
        return subprocess.run([sys.executable, str(SCRIPT), "--date", "2026-11-22", *names],
                              env=env, capture_output=True, text=True)

    def rows(self):
        return [l for l in (self.assets / "LICENSES.md").read_text().splitlines() if l.startswith("| `")]

    def test_keep_copies_and_licenses(self):
        r = self.keep("v1", "m1")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual((self.assets / "v1.mp4").read_bytes(), b"video")
        self.assertEqual((self.assets / "m1.mp3").read_bytes(), b"music")
        rows = self.rows()
        self.assertEqual(len(rows), 2)
        self.assertIn("veo-3.1-fast-generate-001", next(l for l in rows if "v1.mp4" in l))
        self.assertIn("lyria-002", next(l for l in rows if "m1.mp3" in l))
        self.assertTrue(all("Synthetic (generated)" in l and "2026-11-22" in l for l in rows))
        meta = json.loads((self.assets / "prompts.json").read_text())["entries"]
        v1 = next(e for e in meta if e["name"] == "v1")
        self.assertEqual(v1["prompt"], "an empty lamp-lit room")
        self.assertEqual(v1["negativePrompt"], "text, logos")
        self.assertEqual(next(e for e in meta if e["name"] == "m1")["negativePrompt"], "vocals")

    def test_keep_unknown_writes_nothing(self):
        for names in (("v1", "nope"), ("v1", "gone")):
            r = self.keep(*names)
            self.assertEqual(r.returncode, 2, names)
            self.assertFalse(self.assets.exists() and any(self.assets.iterdir()), names)

    def test_keep_idempotent(self):
        self.keep("v1", "m1")
        r = self.keep("v1", "m1")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(len(self.rows()), 2)
        self.assertEqual(len(json.loads((self.assets / "prompts.json").read_text())["entries"]), 2)

    def test_keep_merges(self):
        self.keep("v1")
        self.keep("m1")
        self.assertEqual(len(self.rows()), 2)
        names = [e["name"] for e in json.loads((self.assets / "prompts.json").read_text())["entries"]]
        self.assertEqual(names, ["m1", "v1"])


class KeepItemTest(unittest.TestCase):
    def test_keep_item_dir(self):
        with tempfile.TemporaryDirectory() as t:
            d = Path(t)
            out, root, prompts = d / "out", d / "root", d / "prompts.json"
            out.mkdir()
            prompts.write_text(json.dumps({"negativePrompt": "x", "musicNegativePrompt": "vocals",
                                           "svgRules": "one stroke", "imageNegativePrompt": "faces",
                                           "entries": [{"name": "a", "kind": "svg", "prompt": "lamp", "viewBox": "0 0 1 1"},
                                                       {"name": "i", "kind": "image", "prompt": "room", "seed": 2,
                                                        "aspectRatio": "16:9"}]}))
            (out / "a.svg").write_text("<svg/>")
            (out / "i.webp").write_bytes(b"img")
            env = {k: v for k, v in os.environ.items() if k != "MEDIAGEN_ASSETS"}
            env.update(MEDIAGEN_OUT=str(out), MEDIAGEN_ASSETS_ROOT=str(root), MEDIAGEN_PROMPTS=str(prompts))
            r = subprocess.run([sys.executable, str(SCRIPT), "--item", "P43", "--date", "2026-11-22", "a", "i"],
                               env=env, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            lic = (root / "P43" / "LICENSES.md").read_text()
            self.assertIn("item P43", lic)
            self.assertIn("| `a.svg` | svg | Synthetic (generated) | `gemini-3.8-flash` |", lic)
            self.assertIn("| `i.webp` | image | Synthetic (generated) | `gemini-2.5-flash-image` |", lic)
            meta = {e["name"]: e for e in json.loads((root / "P43" / "prompts.json").read_text())["entries"]}
            self.assertEqual(meta["a"]["negativePrompt"], "one stroke")
            self.assertEqual(meta["i"]["negativePrompt"], "faces")


if __name__ == "__main__":
    unittest.main()
