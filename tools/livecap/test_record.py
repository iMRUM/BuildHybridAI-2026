import os
import tempfile
import unittest
from pathlib import Path

from livecap import record


class FfmpegCmdTest(unittest.TestCase):
    def test_copies_video_and_audio_into_5_min_segments(self):
        cmd = record.ffmpeg_cmd("https://v", "https://a", Path("/r/s"))
        self.assertEqual(cmd[0], "ffmpeg")
        self.assertIn("-c", cmd)
        self.assertEqual(cmd[cmd.index("-c") + 1], "copy")
        self.assertEqual(cmd[cmd.index("-segment_time") + 1], "300")
        self.assertEqual(cmd.count("-i"), 2)
        self.assertTrue(cmd[-1].startswith("/r/s/"))
        self.assertIn("%Y%m%dT%H%M%S", cmd[-1])

    def test_video_only_stream_has_one_input(self):
        cmd = record.ffmpeg_cmd("https://v", None, Path("/r/s"))
        self.assertEqual(cmd.count("-i"), 1)


class BackoffTest(unittest.TestCase):
    def test_doubles_from_10_and_caps_at_300(self):
        self.assertEqual([record.backoff(n) for n in range(7)], [10, 20, 40, 80, 160, 300, 300])


class PruneTest(unittest.TestCase):
    def test_deletes_old_cut_and_very_old_uncut_segments(self):
        with tempfile.TemporaryDirectory() as d:
            raw = Path(d)
            now = 1_000_000.0
            files = {}
            for name, age, cut in [("cut31", 31, True), ("uncut31", 31, False), ("cut10", 10, True), ("uncut121", 121, False)]:
                p = raw / f"{name}.mkv"
                p.write_bytes(b"x")
                os.utime(p, (now - age * 60, now - age * 60))
                if cut:
                    p.with_suffix(".mkv.cut").write_text("")
                files[name] = p
            gone = record.prune(raw, now)
            self.assertEqual(sorted(p.name for p in gone), ["cut31.mkv", "uncut121.mkv"])
            self.assertFalse(files["cut31"].exists())
            self.assertFalse(files["cut31"].with_suffix(".mkv.cut").exists())
            self.assertTrue(files["uncut31"].exists())
            self.assertTrue(files["cut10"].exists())


if __name__ == "__main__":
    unittest.main()
