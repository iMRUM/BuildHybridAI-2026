"""Offline tests for tools/mediagen/critique.py (a fake curl stands in for Vertex AI).
    python3 -m unittest tools/mediagen/test_critique.py -v
"""
import base64, json, os, subprocess, sys, tempfile, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "critique.py"
NOW_OK = "2026-11-22T12:00:00-08:00"
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")

FAKE_CURL = r"""#!/usr/bin/env bash
url=""; body=""
while [ $# -gt 0 ]; do
  case "$1" in
    --data-binary) body="$2"; shift 2 ;;
    -H|-X) shift 2 ;;
    http*) url="$1"; shift ;;
    *) shift ;;
  esac
done
[ "${body:0:1}" = "@" ] && body="$(cat "${body:1}")"
echo "$url" >> "$FAKE_DIR/urls"
echo "$body" >> "$FAKE_DIR/bodies"
if grep -q BADJSON <<<"$body"; then
  echo '{"candidates":[{"content":{"parts":[{"text":"not json at all"}]}}]}'
else
  cat "$FAKE_DIR/reply.json"
fi
"""

FINDING = {"area": "header", "finding": "The title wraps awkwardly", "severity": "medium",
           "brief_section": "§3", "suggestion": "Balance the heading"}


class CritiqueTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = self.d = Path(self.tmp.name)
        (d / "curl").write_text(FAKE_CURL)
        (d / "curl").chmod(0o755)
        (d / "reply.json").write_text(json.dumps(
            {"candidates": [{"content": {"parts": [{"text": json.dumps({"findings": [FINDING]})}]}}]}))
        self.shots = d / "shots"
        self.shots.mkdir()
        (self.shots / "hub-live.png").write_bytes(PNG)
        (self.shots / "alert-detail-dark.png").write_bytes(PNG)
        (d / "brief.md").write_text("BRIEFTEXT lamplight")
        (d / "critique.md").write_text("REFTEXT critique checklist")

    def tearDown(self):
        self.tmp.cleanup()

    def run_c(self, now=NOW_OK, brief=None):
        env = dict(os.environ, FAKE_DIR=str(self.d), CLIPGEN_CURL=str(self.d / "curl"),
                   CLIPGEN_TOKEN_CMD="echo faketoken", CLIPGEN_NOW=now)
        return subprocess.run([sys.executable, str(SCRIPT), "--shots", str(self.shots), "--out", str(self.d / "c.json"),
                               "--brief", str(brief or self.d / "brief.md"), "--refs", str(self.d / "critique.md")],
                              env=env, capture_output=True, text=True)

    def test_findings_json_shape(self):
        r = self.run_c()
        self.assertEqual(r.returncode, 0, r.stderr)
        out = json.loads((self.d / "c.json").read_text())
        self.assertEqual(out["model"], "gemini-3.8-flash")
        self.assertEqual({f["screen"] for f in out["findings"]}, {"hub-live", "alert-detail-dark"})
        for f in out["findings"]:
            self.assertEqual(set(f), {"screen", "area", "finding", "severity", "brief_section", "suggestion"})
        bodies = [json.loads(b) for b in (self.d / "bodies").read_text().splitlines()]
        self.assertEqual(len(bodies), 2)
        for b in bodies:
            parts = b["contents"][0]["parts"]
            text = " ".join(p.get("text", "") for p in parts)
            self.assertIn("BRIEFTEXT", text)
            self.assertIn("REFTEXT", text)
            self.assertEqual([p["inlineData"]["mimeType"] for p in parts if "inlineData" in p], ["image/png"])
            self.assertEqual(b["generationConfig"]["responseMimeType"], "application/json")
        self.assertTrue(all(u.startswith("https://aiplatform.googleapis.com/") and u.endswith("/locations/global/publishers/google/models/gemini-3.8-flash:generateContent")
                            for u in (self.d / "urls").read_text().split()))

    def test_bad_json_is_reported(self):
        (self.d / "brief.md").write_text("BADJSON")
        r = self.run_c()
        self.assertEqual(r.returncode, 1)
        out = json.loads((self.d / "c.json").read_text())
        self.assertEqual(sorted(e["screen"] for e in out["errors"]), ["alert-detail-dark", "hub-live"])
        self.assertIn("not JSON", r.stderr)

    def test_deadline(self):
        r = self.run_c(now="2026-11-24T00:00:00-08:00")
        self.assertEqual(r.returncode, 3)
        self.assertFalse((self.d / "urls").exists())


if __name__ == "__main__":
    unittest.main()
