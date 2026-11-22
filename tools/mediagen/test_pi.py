"""Tests for tools/mediagen/pi.sh with fake ssh/rsync (nothing leaves this machine).
    python3 -m unittest tools/mediagen/test_pi.py -v
"""
import os, subprocess, tempfile, unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "pi.sh"


class PiTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = Path(self.tmp.name)
        for tool in ("ssh", "rsync"):
            f = d / tool
            f.write_text(f'#!/usr/bin/env bash\nprintf "%s\\n" "{tool} $*" >> "{d}/calls"\ncat > /dev/null\n')
            f.chmod(0o755)
        self.d = d

    def tearDown(self):
        self.tmp.cleanup()

    def run_pi(self, *args):
        env = dict(os.environ, PATH=f"{self.d}:{os.environ['PATH']}", REVIEW_HOST="pi", REVIEW_USER="u",
                   REVIEW_KEY="/nonexistent", CLIPGEN_TOKEN_CMD="echo faketoken")
        r = subprocess.run(["bash", str(SCRIPT), *args], env=env, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=30)
        start = [l for l in (self.d / "calls").read_text().splitlines() if "generate.py" in l]
        return r, start[-1]

    def test_run_without_names_passes_no_empty_argument(self):
        r, start = self.run_pi("run")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("mediagen/generate.py >", start)
        self.assertNotIn("''", start)

    def test_run_with_names_passes_them(self):
        r, start = self.run_pi("run", "music-calm-a", "broll-living-lamp-a")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("generate.py music-calm-a broll-living-lamp-a >", start)


if __name__ == "__main__":
    unittest.main()
