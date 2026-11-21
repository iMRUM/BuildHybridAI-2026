"""Tests for build_generated.py (P45): python3 -m unittest tools/clipgen/test_build_generated.py"""
import json, os, subprocess, sys, tempfile, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def tone(path: Path, seconds: float = 2) -> None:
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
                    f"sine=frequency=500:duration={seconds}", "-ac", "1", str(path)], check=True)


def streams(path: Path, kind: str) -> str:
    return subprocess.run(["ffprobe", "-v", "error", "-select_streams", kind, "-show_entries", "stream=index",
                           "-of", "csv=p=0", str(path)], capture_output=True, text=True).stdout.strip()


AUD = {"smoke-alarm": False, "baby-crying": True, "glass-breaking": False, "call-for-help": False}


class BuildGenerated(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        (self.tmp / "out").mkdir()
        (self.tmp / "clips").mkdir()
        os.environ["CLIPGEN_OUT"] = str(self.tmp / "out")
        os.environ["BUILD_CLIPS"] = str(self.tmp / "clips")
        os.environ["REVIEW_DIR"] = str(self.tmp / "review")
        import importlib, build_generated
        self.bg = importlib.reload(build_generated)

    def test_video_dest(self):
        files = self.bg.harness_files({"name": "fall", "prompt": "x"})
        self.assertEqual([(s.name, str(d.relative_to(self.tmp / "clips"))) for s, d in files],
                         [("fall.mp4", "visual/gen-fall.mp4")])

    def test_still_variants_dest(self):
        files = self.bg.harness_files({"name": "hob", "kind": "still", "variants": 2, "prompt": "x"})
        self.assertEqual([str(d.relative_to(self.tmp / "clips")) for _, d in files],
                         ["visual/gen-hob-1.jpg", "visual/gen-hob-2.jpg"])

    def test_tts_and_audio_dest(self):
        for k in ("tts", "audio"):
            (_, d), = self.bg.harness_files({"name": "x", "kind": k, "prompt": "x"})
            self.assertEqual(str(d.relative_to(self.tmp / "clips")), "audio/gen-x.mp3")

    def test_derive_uses_source_output(self):
        tone(self.tmp / "out" / "src.mp3")
        clips = [{"name": "src", "kind": "tts", "prompt": "x", "labels": AUD},
                 {"name": "far", "derive": {"from": "src", "volume": 0.25, "noise": 0.3}, "labels": AUD}]
        built = self.bg.build(clips, only=None)
        dest = self.tmp / "clips" / "audio" / "gen-far.mp3"
        self.assertIn(dest, built)
        self.assertTrue(streams(dest, "a"))
        args = self.bg.derive_args(clips[1]["derive"], self.tmp / "out" / "src.mp3", dest)
        self.assertIn("volume=0.25", " ".join(args))
        self.assertIn("amplitude=0.3", " ".join(args))

    def test_derive_from_file(self):
        tone(self.tmp / "cc.mp3")
        clip = {"name": "cc-door", "derive": {"fromFile": str(self.tmp / "cc.mp3"), "volume": 0.5, "noise": 0.05,
                                              "filter": "lowpass=f=800"}, "labels": AUD}
        (src, dest), = self.bg.harness_files(clip)
        self.assertEqual(src, self.tmp / "cc.mp3")
        self.assertIn("lowpass=f=800", " ".join(self.bg.derive_args(clip["derive"], src, dest)))

    def test_missing_output_skipped_and_reported(self):
        clips = [{"name": "nope", "kind": "tts", "prompt": "x", "labels": AUD}]
        built = self.bg.build(clips, only=None)
        self.assertEqual(built, [])
        self.assertIn("nope", " ".join(self.bg.MISSING))

    def test_built_file_without_source_kept(self):
        (self.tmp / "clips" / "visual").mkdir()
        (self.tmp / "clips" / "visual" / "gen-fall.mp4").write_bytes(b"P33")
        built = self.bg.build([{"name": "fall", "prompt": "P33"}], only=None)
        self.assertEqual(built, [])
        self.assertEqual(self.bg.MISSING, [])
        self.assertEqual((self.tmp / "clips" / "visual" / "gen-fall.mp4").read_bytes(), b"P33")

    def test_only_filters_batch(self):
        tone(self.tmp / "out" / "a.mp3")
        tone(self.tmp / "out" / "b.mp3")
        clips = [{"name": "a", "kind": "tts", "batch": "audio", "prompt": "x", "labels": AUD},
                 {"name": "b", "kind": "tts", "batch": "other", "prompt": "x", "labels": AUD}]
        built = self.bg.build(clips, only="audio")
        self.assertEqual([p.name for p in built], ["gen-a.mp3"])

    def test_queue_entries_one_per_file(self):
        (self.tmp / "clips" / "visual").mkdir()
        for n in ("gen-hob-1.jpg", "gen-hob-2.jpg", "gen-fall2.mp4"):
            (self.tmp / "clips" / "visual" / n).write_bytes(b"x")
        clips = [
            {"name": "hob", "kind": "still", "variants": 2, "batch": "stills", "prompt": "a hob", "room": "Kitchen",
             "labels": {"stove-left-on": True}, "unattended": True},
            {"name": "fall2", "batch": "video", "prompt": "a fall", "room": "Hallway",
             "labels": {"person-fallen": True}, "frames": {"startSec": 4, "count": 3, "spacingMs": 800}},
            {"name": "fall", "prompt": "P33, already in the manifest"},  # no labels: not queued
            {"name": "gone", "kind": "tts", "batch": "audio", "prompt": "x", "labels": AUD},  # not built: not queued
        ]
        q = self.bg.queue_entries(clips)
        self.assertEqual([e["id"] for e in q], ["gen-hob-1", "gen-hob-2", "gen-fall2"])
        self.assertEqual(q[0]["file"], "visual/gen-hob-1.jpg")
        self.assertEqual(q[0]["labels"], {"stove-left-on": True})
        self.assertEqual(q[0]["unattended"], True)
        self.assertEqual(q[2]["frames"], {"startSec": 4, "count": 3, "spacingMs": 800})
        self.assertEqual(q[2]["kind"], "video")
        self.assertEqual(q[0]["source"], "hob")


if __name__ == "__main__":
    unittest.main()
