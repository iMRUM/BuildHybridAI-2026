"""Offline tests for the P84 long demo clip tools.  python3 -m unittest tools/clipgen/test_p84.py"""
import base64, json, os, re, subprocess, sys, tempfile, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
os.environ.setdefault("CLIPGEN_POLL_S", "0")
import p84_prompts as pr  # noqa: E402
import p84_long as lg  # noqa: E402

BANNED = re.compile(r"\b(text|captions?|logos?|child|children|kids?|subtitles?)\b", re.I)


def testsrc(path: Path, sec: float, audio: bool = True) -> Path:
    args = ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc=size=160x90:rate=24:duration={sec}"]
    if audio:
        args += ["-f", "lavfi", "-i", f"sine=frequency=440:duration={sec}", "-c:a", "aac"]
    subprocess.run(args + ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-shortest", str(path)], check=True)
    return path


class FakeVx:
    """Veo stand-in: text-to-video gives 8 s; an extend gives back the input plus 7 s (as the spike showed)."""

    def __init__(self, work: Path, fail_extend_at: int = 0):
        self.work, self.calls, self.fail_extend_at, self.n_ext = work, [], fail_extend_at, 0
        self.pending = None

    def call(self, endpoint, body, model=None):
        self.calls.append((endpoint, body))
        if endpoint == "predictLongRunning":
            inst = body["instances"][0]
            if "video" in inst:
                self.n_ext += 1
                if self.fail_extend_at and self.n_ext >= self.fail_extend_at:
                    self.pending = {"done": True, "error": {"message": "boom"}}
                    return {"name": "op"}
                src = self.work / "fx_in.mp4"
                src.write_bytes(base64.b64decode(inst["video"]["bytesBase64Encoded"]))
                add = testsrc(self.work / "fx_add.mp4", 7)
                out = self.work / "fx_out.mp4"
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-i", str(add), "-filter_complex",
                                "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]", "-map", "[v]", "-map", "[a]",
                                "-c:v", "libx264", "-c:a", "aac", str(out)], check=True)
            else:
                out = testsrc(self.work / "fx_base.mp4", 8)
            self.pending = {"done": True, "response": {"videos": [{"bytesBase64Encoded": base64.b64encode(out.read_bytes()).decode()}]}}
            return {"name": "op"}
        return self.pending


class Prompts(unittest.TestCase):
    def test_eight_scenarios(self):
        self.assertEqual(set(pr.SCENARIOS), {"fire", "cat", "fall", "baby", "lab", "classroom", "hillside", "creek"})

    def test_every_scenario_has_3_variants(self):
        for sid, s in pr.SCENARIOS.items():
            self.assertGreaterEqual(len(s["variants"]), 3, sid)
            ids = [v["id"] for v in s["variants"]]
            self.assertEqual(len(ids), len(set(ids)), sid)

    def test_event_starts_by_segment_3(self):
        for sid, s in pr.SCENARIOS.items():
            for v in s["variants"]:
                idx = [i for i, seg in enumerate(v["segments"]) if re.search(s["event"], seg, re.I)]
                self.assertTrue(idx and idx[0] <= 2, f"{sid}/{v['id']}")
                self.assertGreaterEqual(len(v["segments"]), 3, f"{sid}/{v['id']}")

    def test_no_text_terms(self):
        for sid, s in pr.SCENARIOS.items():
            for v in s["variants"]:
                for seg in v["segments"]:
                    self.assertIsNone(BANNED.search(seg), f"{sid}/{v['id']}: {seg}")

    def test_fire_has_nobody(self):
        for v in pr.SCENARIOS["fire"]["variants"]:
            for seg in v["segments"]:
                self.assertIn("Nobody is in the room", seg, v["id"])

    def test_cameras_and_rules(self):
        cams = {s["camera"] for s in pr.SCENARIOS.values()}
        self.assertEqual(len(cams), 8)
        for s in pr.SCENARIOS.values():
            self.assertTrue(s["rule"] and s["room"] and s["title"])
        self.assertTrue(pr.SCENARIOS["baby"]["audio"])


class Long(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.scn = pr.SCENARIOS["fire"]
        self.var = self.scn["variants"][0]

    def test_extends_for_target(self):
        self.assertEqual(lg.extends_for(64), 8)
        self.assertEqual(lg.extends_for(8), 0)
        self.assertEqual(lg.extends_for(20), 2)

    def test_append_only_new_tail(self):
        cur = testsrc(self.tmp / "cur.mp4", 20)
        ext = testsrc(self.tmp / "ext.mp4", 15)  # an 8 s input plus 7 s
        dest = self.tmp / "joined.mp4"
        lg.append_tail(cur, ext, 8.0, dest, self.tmp)
        self.assertAlmostEqual(lg.duration(dest), 27.0, delta=0.3)

    def test_build_reaches_target(self):
        vx = FakeVx(self.tmp)
        out = lg.build("fire", self.var, 22, self.tmp / "root", vx, seed=7)
        self.assertIsNotNone(out)
        self.assertTrue(out.is_file() and out.parent == self.tmp / "root" / "final" / "fire")
        self.assertAlmostEqual(lg.duration(out), 22.0, delta=0.5)
        ext_calls = [b for e, b in vx.calls if e == "predictLongRunning" and "video" in b["instances"][0]]
        self.assertEqual(len(ext_calls), 2)
        self.assertEqual(ext_calls[0]["instances"][0]["prompt"], self.var["segments"][1])

    def test_atomic_on_failure(self):
        vx = FakeVx(self.tmp, fail_extend_at=1)
        out = lg.build("fire", self.var, 22, self.tmp / "root", vx, seed=7)
        self.assertIsNone(out)
        self.assertFalse(any((self.tmp / "root" / "final").rglob("*.mp4")))

    def test_audio_scenario_writes_m4a(self):
        vx = FakeVx(self.tmp)
        out = lg.build("baby", pr.SCENARIOS["baby"]["variants"][0], 15, self.tmp / "root", vx, seed=3)
        self.assertEqual(out.suffix, ".m4a")
        self.assertTrue(out.is_file())


if __name__ == "__main__":
    unittest.main()
