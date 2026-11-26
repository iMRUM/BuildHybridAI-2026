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


class StallTest(unittest.TestCase):
    def test_newest_segment_older_than_10_min_is_a_stall(self):
        with tempfile.TemporaryDirectory() as d:
            raw = Path(d)
            now = 1_000_000.0
            self.assertTrue(record.stalled(raw, now, started=now - 1200))  # 20 min and no segment at all
            p = raw / "a.mkv"
            p.write_bytes(b"x")
            os.utime(p, (now - 700, now - 700))
            self.assertTrue(record.stalled(raw, now, started=now - 1200))
            os.utime(p, (now - 100, now - 100))
            self.assertFalse(record.stalled(raw, now, started=now - 1200))

    def test_a_fresh_start_is_not_a_stall(self):
        with tempfile.TemporaryDirectory() as d:
            self.assertFalse(record.stalled(Path(d), 1_000_000.0, started=1_000_000.0 - 300))


class SupervisorTest(unittest.TestCase):
    def test_unresolvable_stream_is_retried_until_stopped(self):
        import threading
        stop = threading.Event()
        calls = []
        real_resolve, real_backoff = record.resolve, record.backoff
        def failing(ytdlp, url, fmt):
            calls.append(url)
            if len(calls) >= 3:
                stop.set()
            raise RuntimeError("HLS URL expired")
        record.resolve, record.backoff = failing, lambda n: 0
        try:
            with tempfile.TemporaryDirectory() as d:
                s = {"id": "s", "url": "https://x", "audio": False}
                t = threading.Thread(target=record.run_stream, args=(s, Path(d), "yt-dlp", stop))
                t.start()
                t.join(5)
                self.assertFalse(t.is_alive())
                self.assertEqual(len(calls), 3)
        finally:
            record.resolve, record.backoff = real_resolve, real_backoff


if __name__ == "__main__":
    unittest.main()
