import tempfile
import unittest
from pathlib import Path

from livecap import cut


class ClosedSegmentsTest(unittest.TestCase):
    def test_excludes_the_newest_segment_and_cut_ones(self):
        with tempfile.TemporaryDirectory() as d:
            raw = Path(d)
            for n in ["20261122T100000", "20261122T100500", "20261122T101000"]:
                (raw / f"{n}.mkv").write_bytes(b"x")
            (raw / "20261122T100000.mkv.cut").write_text("")
            self.assertEqual([p.name for p in cut.closed_segments(raw)], ["20261122T100500.mkv"])


class PickTimesTest(unittest.TestCase):
    def test_no_scene_change_gives_one_periodic_cut(self):
        picks = cut.pick_times(300, [], "s1", 3)
        self.assertEqual(len(picks), 1)
        t, reason = picks[0]
        self.assertEqual(reason, "periodic")
        self.assertTrue(0 <= t <= 292)

    def test_is_deterministic_per_seed(self):
        self.assertEqual(cut.pick_times(300, [50, 200], "abc", 3), cut.pick_times(300, [50, 200], "abc", 3))

    def test_scene_cuts_are_spaced_capped_and_in_bounds(self):
        scenes = [5, 20, 70, 71, 140, 210, 296]
        picks = cut.pick_times(300, scenes, "seed", 3)
        periodic = [t for t, r in picks if r == "periodic"]
        scene = sorted(t for t, r in picks if r == "scene")
        self.assertEqual(len(periodic), 1)
        self.assertLessEqual(len(scene), 3)
        self.assertTrue(all(0 <= t <= 292 for t, _ in picks))
        self.assertTrue(all(b - a >= 60 for a, b in zip(scene, scene[1:])))
        self.assertTrue(all(abs(t - periodic[0]) >= 30 for t in scene))

    def test_short_segment_gives_nothing(self):
        self.assertEqual(cut.pick_times(5, [1], "s", 3), [])


class SceneParseTest(unittest.TestCase):
    def test_reads_pts_time_from_showinfo(self):
        err = "[Parsed_showinfo_1 @ 0x1] n:   0 pts:  1 pts_time:12.5 duration:1\n[Parsed_showinfo_1 @ 0x1] n:   1 pts: 2 pts_time:80 x\n"
        self.assertEqual(cut.parse_scene_times(err), [12.5, 80.0])


if __name__ == "__main__":
    unittest.main()
