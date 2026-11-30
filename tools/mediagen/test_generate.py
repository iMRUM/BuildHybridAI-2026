"""Offline tests for tools/mediagen/generate.py (a fake curl stands in for Vertex AI).
    python3 -m unittest tools/mediagen/test_generate.py -v
"""
import base64, importlib.util, json, os, subprocess, sys, tempfile, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE / "generate.py"
NOW_OK = "2026-11-22T12:00:00-08:00"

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
case "$url" in
  *:predict)
    if grep -q BLOCKME <<<"$body"; then echo '{"predictions":[]}'; exit 0; fi
    printf '{"predictions":[{"audioContent":"%s","mimeType":"audio/wav"}]}' "$(cat "$FAKE_DIR/wav.b64")" ;;
  *:predictLongRunning) echo '{"name":"op/1"}' ;;
  *:generateContent) cat "$FAKE_DIR/gc.json" ;;
  *:fetchPredictOperation)
    printf '{"name":"op/1","done":true,"response":{"videos":[{"bytesBase64Encoded":"%s"}]}}' "$(cat "$FAKE_DIR/mp4.b64")" ;;
esac
"""


def ff(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


class MediagenTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fix = tempfile.TemporaryDirectory()
        d = Path(cls.fix.name)
        ff("-f", "lavfi", "-i", "testsrc=size=320x180:rate=10", "-f", "lavfi", "-i", "sine=frequency=440",
           "-t", "1", "-c:v", "libx264", "-c:a", "aac", "-shortest", str(d / "s.mp4"))
        ff("-f", "lavfi", "-i", "sine=frequency=300:sample_rate=48000", "-t", "1", "-ac", "2", str(d / "s.wav"))
        cls.mp4_b64 = base64.b64encode((d / "s.mp4").read_bytes()).decode()
        cls.wav_b64 = base64.b64encode((d / "s.wav").read_bytes()).decode()
        ff("-f", "lavfi", "-i", "testsrc=size=1920x1080", "-frames:v", "1", str(d / "s.png"))
        cls.png_b64 = base64.b64encode((d / "s.png").read_bytes()).decode()

    @classmethod
    def tearDownClass(cls):
        cls.fix.cleanup()

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.d = Path(self.tmp.name)
        (self.d / "mp4.b64").write_text(self.mp4_b64)
        (self.d / "wav.b64").write_text(self.wav_b64)
        curl = self.d / "curl"
        curl.write_text(FAKE_CURL)
        curl.chmod(0o755)
        self.out = self.d / "out"
        self.prompts = self.d / "prompts.json"
        self.write_prompts([
            {"name": "m1", "kind": "music", "prompt": "calm warm piano", "seed": 11},
            {"name": "v1", "kind": "video", "prompt": "a lamp-lit empty room", "seed": 21},
        ])

    def tearDown(self):
        self.tmp.cleanup()

    def write_prompts(self, entries):
        self.prompts.write_text(json.dumps({"negativePrompt": "text, logos", "musicNegativePrompt": "vocals",
                                            "entries": entries}))

    def run_gen(self, *args, now=NOW_OK, project=None):
        env = dict(os.environ, FAKE_DIR=str(self.d), CLIPGEN_CURL=str(self.d / "curl"),
                   CLIPGEN_TOKEN_CMD="echo faketoken", CLIPGEN_POLL_S="0", CLIPGEN_NOW=now,
                   MEDIAGEN_OUT=str(self.out), MEDIAGEN_PROMPTS=str(self.prompts))
        env.pop("CLIPGEN_PROJECT", None)
        if project:
            env["CLIPGEN_PROJECT"] = project
        return subprocess.run([sys.executable, str(SCRIPT), *args], env=env, capture_output=True, text=True)

    def urls(self):
        f = self.d / "urls"
        return f.read_text().split() if f.exists() else []

    def probe(self, path):
        r = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(path)],
                           capture_output=True, text=True, check=True)
        return json.loads(r.stdout)["streams"]

    def test_music_body(self):
        spec = importlib.util.spec_from_file_location("mediagen_generate", SCRIPT)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        body = mod.music_body({"musicNegativePrompt": "vocals"}, {"prompt": "p", "seed": 7})
        self.assertEqual(body, {"instances": [{"prompt": "p", "negative_prompt": "vocals", "seed": 7}],
                                "parameters": {}})

    def test_music_writes_mp3(self):
        r = self.run_gen("m1")
        self.assertEqual(r.returncode, 0, r.stderr)
        streams = self.probe(self.out / "m1.mp3")
        self.assertEqual(streams[0]["codec_name"], "mp3")
        self.assertEqual(streams[0]["channels"], 2)
        self.assertTrue(self.urls()[0].endswith("/models/lyria-002:predict"))

    def test_video_writes_mp4_without_audio(self):
        r = self.run_gen("v1")
        self.assertEqual(r.returncode, 0, r.stderr)
        kinds = [s["codec_type"] for s in self.probe(self.out / "v1.mp4")]
        self.assertEqual(kinds, ["video"])
        first = json.loads((self.d / "bodies").read_text().splitlines()[0])
        self.assertIs(first["parameters"]["generateAudio"], False)

    def test_music_blocked_continues(self):
        self.write_prompts([
            {"name": "a", "kind": "music", "prompt": "BLOCKME", "seed": 1},
            {"name": "b", "kind": "music", "prompt": "fine", "seed": 2},
        ])
        r = self.run_gen()
        self.assertEqual(r.returncode, 1)
        self.assertIn("a:", r.stderr)
        self.assertFalse((self.out / "a.mp3").exists())
        self.assertTrue((self.out / "b.mp3").exists())

    def test_skip_existing(self):
        self.out.mkdir()
        (self.out / "m1.mp3").write_bytes(b"x")
        r = self.run_gen("m1")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.urls(), [])

    def test_deadline_refuses(self):
        r = self.run_gen("m1", now="2026-12-01T00:00:00-08:00")
        self.assertEqual(r.returncode, 3)
        self.assertEqual(self.urls(), [])

    # --- P109: any project but the quota one is billed, as in clipgen ---

    def test_help_names_billed_projects(self):
        r = self.run_gen("--help")
        self.assertIn("any project but the quota one", " ".join(r.stdout.split()))

    def test_billed_project_refused(self):
        r = self.run_gen("m1", project="hearthguard-2026")
        self.assertEqual(r.returncode, 3, r.stderr)
        self.assertIn("--i-know-its-billed", r.stderr)
        self.assertEqual(self.urls(), [])

    def test_billed_project_override(self):
        r = self.run_gen("--i-know-its-billed", "m1", project="hearthguard-2026")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(any("projects/hearthguard-2026/" in u for u in self.urls()), self.urls())

    def test_billed_project_dry_run(self):
        r = self.run_gen("--dry-run", "m1", project="hearthguard-2026")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.urls(), [])

    def test_dry_run_sends_nothing(self):
        r = self.run_gen("--dry-run")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.urls(), [])
        self.assertIn('"negative_prompt": "vocals"', r.stdout)
        self.assertIn('"generateAudio": false', r.stdout)

    def test_unknown_name(self):
        r = self.run_gen("nope")
        self.assertEqual(r.returncode, 2)

    # --- P43 kinds ---

    SVG_OK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><path d="M10 10L50 50" stroke="currentColor" fill="none"/></svg>'

    def reply_text(self, text):
        (self.d / "gc.json").write_text(json.dumps({"candidates": [{"content": {"parts": [{"text": text}]}}]}))

    def reply_image(self):
        (self.d / "gc.json").write_text(json.dumps(
            {"candidates": [{"content": {"parts": [{"inlineData": {"mimeType": "image/png", "data": self.png_b64}}]}}]}))

    def p43_prompts(self, entries):
        self.prompts.write_text(json.dumps({"negativePrompt": "text", "musicNegativePrompt": "vocals",
                                            "svgRules": "SVGRULES-single stroke", "imageNegativePrompt": "faces",
                                            "entries": entries}))

    def test_svg_written_and_stripped(self):
        self.p43_prompts([{"name": "a", "kind": "svg", "prompt": "a lamp", "viewBox": "0 0 160 120"}])
        self.reply_text("Here you go:\n```svg\n" + self.SVG_OK + "\n```\n")
        r = self.run_gen("a")
        self.assertEqual(r.returncode, 0, r.stderr)
        text = (self.out / "a.svg").read_text().strip()
        self.assertTrue(text.startswith("<svg"), text)
        self.assertTrue(text.endswith("</svg>"), text)
        self.assertIn('viewBox="0 0 160 120"', text)
        self.assertTrue(self.urls()[0].startswith("https://aiplatform.googleapis.com/"))
        self.assertTrue(self.urls()[0].endswith("/locations/global/publishers/google/models/gemini-3.8-flash:generateContent"))

    def test_svg_rejects_unsafe(self):
        bad = {
            "script": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><script>x()</script></svg>',
            "onload": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" onload="x()"><path d="M0 0"/></svg>',
            "href": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><use href="https://x/y#a"/></svg>',
            "foreignObject": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><foreignObject/></svg>',
            "text": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><text>hi</text></svg>',
            "image": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><image href="#a"/></svg>',
            "viewBox": '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0"/></svg>',
        }
        self.p43_prompts([{"name": "a", "kind": "svg", "prompt": "a lamp", "viewBox": "0 0 160 120"}])
        for why, svg in bad.items():
            with self.subTest(why):
                self.reply_text(svg)
                r = self.run_gen("a")
                self.assertEqual(r.returncode, 1, r.stdout)
                self.assertFalse((self.out / "a.svg").exists())
                self.assertIn(why, r.stderr)

    def test_svg_problems_ok(self):
        spec = importlib.util.spec_from_file_location("mediagen_generate", SCRIPT)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        self.assertEqual(mod.svg_problems(self.SVG_OK, "0 0 160 120"), [])
        self.assertEqual(mod.svg_problems('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120">'
                                          '<use href="#a"/></svg>', "0 0 160 120"), [])

    def test_image_webp_under_cap(self):
        self.p43_prompts([{"name": "i", "kind": "image", "prompt": "a lamp", "seed": 1, "aspectRatio": "16:9"}])
        self.reply_image()
        r = self.run_gen("i")
        self.assertEqual(r.returncode, 0, r.stderr)
        p = self.out / "i.webp"
        st = self.probe(p)[0]
        self.assertEqual(st["codec_name"], "webp")
        self.assertLessEqual(st["width"], 1600)
        self.assertLessEqual(p.stat().st_size, 120_000)
        body = json.loads((self.d / "bodies").read_text().splitlines()[0])
        self.assertEqual(body["generationConfig"]["imageConfig"]["aspectRatio"], "16:9")
        self.assertEqual(body["generationConfig"]["seed"], 1)
        self.assertIn("faces", json.dumps(body))
        self.assertTrue(self.urls()[0].endswith("/models/gemini-2.5-flash-image:generateContent"))

    def test_sound_trimmed_and_faded(self):
        self.p43_prompts([{"name": "s", "kind": "sound", "prompt": "a marimba note", "seed": 1,
                           "startSec": 0.1, "lengthSec": 0.8}])
        r = self.run_gen("s")
        self.assertEqual(r.returncode, 0, r.stderr)
        st = self.probe(self.out / "s.mp3")[0]
        self.assertEqual(st["channels"], 1)
        self.assertAlmostEqual(float(st["duration"]), 0.8, delta=0.08)

    def test_dry_run_svg_includes_rules(self):
        self.p43_prompts([{"name": "a", "kind": "svg", "prompt": "a lamp", "viewBox": "0 0 160 120"}])
        r = self.run_gen("--dry-run")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("SVGRULES", r.stdout)
        self.assertEqual(self.urls(), [])


if __name__ == "__main__":
    unittest.main()
