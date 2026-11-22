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

    # --- P53: a stable 25% sample per rule, plus disagreement flags
    @staticmethod
    def p53(n_pos: int, n_neg: int, batch: str = "p53-still", start: int = 0) -> list:
        return [{"name": f"p53-r-{'p' if pos else 'n'}{i}-0", "kind": "still", "batch": batch, "prompt": "x",
                 "labels": {"r": pos}} for pos, n in ((True, n_pos), (False, n_neg)) for i in range(start, start + n)]

    def test_sample_is_deterministic(self):
        clips = self.p53(14, 20)
        self.assertEqual(self.bg.sample_ids(clips), self.bg.sample_ids(clips))

    def test_sample_has_two_per_class(self):
        s = self.bg.sample_ids(self.p53(14, 20))
        self.assertGreaterEqual(sum(1 for i in s if "-p" in i), 2)
        self.assertGreaterEqual(sum(1 for i in s if "-n" in i), 2)

    def test_sample_never_shrinks_as_round2_lands(self):
        r1 = self.p53(14, 20)
        before = self.bg.sample_ids(r1)
        after = self.bg.sample_ids(r1 + self.p53(30, 40, batch="p53r2-still", start=100))
        self.assertLessEqual(before, after)

    def test_sample_ids_are_harness_ids(self):
        s = self.bg.sample_ids(self.p53(14, 20))
        self.assertTrue(all(i.startswith("gen-p53-r-") and i.endswith("-1") for i in s))

    def test_queue_marks_p53_sample_and_flags(self):
        (self.tmp / "clips" / "visual").mkdir()
        clips = self.p53(14, 20) + [{"name": "hob", "kind": "still", "batch": "stills", "prompt": "x",
                                     "labels": {"stove-left-on": True}}]
        for c in clips:
            (self.tmp / "clips" / "visual" / f"gen-{c['name']}-1.jpg").write_bytes(b"x")
        (self.tmp / "review").mkdir()
        (self.tmp / "review" / "flags.json").write_text(json.dumps({"gen-p53-r-n3-0-1": "disagreement"}))
        q = {e["id"]: e for e in self.bg.queue_entries(clips)}
        sampled = self.bg.sample_ids(clips)
        self.assertTrue(all(q[i]["sampled"] for i in sampled))
        self.assertTrue(all(e["p53"] for i, e in q.items() if i.startswith("gen-p53")))
        self.assertNotIn("sampled", q["gen-hob-1"])
        self.assertNotIn("p53", q["gen-hob-1"])
        self.assertEqual(q["gen-p53-r-n3-0-1"]["flag"], "disagreement")
        self.assertNotIn("flag", q["gen-p53-r-n4-0-1"])

    def test_failed_ffmpeg_leaves_no_partial_copy(self):
        tone(self.tmp / "out" / "a.mp3")
        clips = [{"name": "a", "kind": "audio", "batch": "p53-audio", "prompt": "x", "labels": AUD}]
        real = self.bg.subprocess.run

        def half_write(args, **kw):  # ffmpeg writes part of its output, then dies
            Path(args[-1]).write_bytes(b"partial")
            return real(["false"], **kw)

        self.bg.subprocess.run = half_write
        try:
            self.assertEqual(self.bg.build(clips, None), [])
        finally:
            self.bg.subprocess.run = real
        self.assertEqual(list((self.tmp / "clips").rglob("*.mp3")), [])
        self.assertEqual(len(self.bg.build(clips, None)), 1)  # and the next pass builds it

    def test_queue_written_atomically(self):
        target = self.tmp / "review" / "queue.json"
        target.parent.mkdir()
        replaced = []
        real = self.bg.os.replace
        self.bg.os.replace = lambda a, b: (replaced.append((Path(a).parent, Path(b))), real(a, b))
        try:
            self.bg.write_atomic(target, '{"clips": []}\n')
        finally:
            self.bg.os.replace = real
        self.assertEqual(replaced, [(target.parent, target)])
        self.assertEqual(json.loads(target.read_text()), {"clips": []})
        self.assertEqual(sorted(p.name for p in target.parent.iterdir()), ["queue.json"])

    def test_build_skips_up_to_date_copies(self):
        tone(self.tmp / "out" / "a.mp3")
        clips = [{"name": "a", "kind": "audio", "batch": "p53-audio", "prompt": "x", "labels": AUD}]
        self.assertEqual(len(self.bg.build(clips, None)), 1)
        self.assertEqual(self.bg.build(clips, None), [])


if __name__ == "__main__":
    unittest.main()
