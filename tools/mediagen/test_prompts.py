"""Lint for tools/mediagen/prompts.json.
    python3 -m unittest tools/mediagen/test_prompts.py -v
"""
import json, re, subprocess, sys, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SPEC = json.loads((HERE / "prompts.json").read_text())
BANNED = ("logo", "logos", "brand", "text", "sign", "label", "face", "faces")


class PromptsTest(unittest.TestCase):
    def test_counts_and_kinds(self):
        kinds = [e["kind"] for e in SPEC["entries"]]
        self.assertEqual(kinds.count("video"), 12)
        self.assertEqual(kinds.count("music"), 6)
        self.assertEqual(set(kinds), {"video", "music"})

    def test_unique_names_and_seeds(self):
        names = [e["name"] for e in SPEC["entries"]]
        self.assertEqual(len(names), len(set(names)))
        for k in ("video", "music"):
            seeds = [e["seed"] for e in SPEC["entries"] if e["kind"] == k]
            self.assertTrue(all(isinstance(s, int) for s in seeds))
            self.assertEqual(len(seeds), len(set(seeds)), k)

    def test_no_banned_words_in_prompts(self):
        for e in SPEC["entries"]:
            words = set(re.findall(r"[a-z]+", e["prompt"].lower()))
            self.assertFalse(words & set(BANNED), f"{e['name']}: {words & set(BANNED)}")

    def test_dry_run_all(self):
        r = subprocess.run([sys.executable, str(HERE / "generate.py"), "--dry-run"], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.stdout.count('"instances"'), 18)


P43 = json.loads((HERE / "prompts-p43.json").read_text())


class P43PromptsTest(unittest.TestCase):
    def test_kinds_and_fields(self):
        kinds = [e["kind"] for e in P43["entries"]]
        self.assertEqual(set(kinds), {"svg", "image", "sound"})
        for e in P43["entries"]:
            if e["kind"] == "svg":
                self.assertIn("viewBox", e, e["name"])
            if e["kind"] == "image":
                self.assertIn("aspectRatio", e, e["name"])
            if e["kind"] == "sound":
                self.assertTrue(0.3 <= e["lengthSec"] <= 1.5, e["name"])
        names = [e["name"] for e in P43["entries"]]
        self.assertEqual(len(names), len(set(names)))

    def test_no_banned_words_in_p43_prompts(self):
        for e in P43["entries"]:
            words = set(re.findall(r"[a-z]+", e["prompt"].lower()))
            self.assertFalse(words & set(BANNED), f"{e['name']}: {words & set(BANNED)}")

    def test_p43_dry_run(self):
        env = dict(__import__("os").environ, MEDIAGEN_PROMPTS=str(HERE / "prompts-p43.json"))
        r = subprocess.run([sys.executable, str(HERE / "generate.py"), "--dry-run"], capture_output=True, text=True, env=env)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.stdout.count('"contents"') + r.stdout.count('"instances"'), len(P43["entries"]))


if __name__ == "__main__":
    unittest.main()
