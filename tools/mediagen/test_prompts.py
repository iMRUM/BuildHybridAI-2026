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


if __name__ == "__main__":
    unittest.main()
