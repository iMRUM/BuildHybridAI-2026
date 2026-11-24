import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from livecap import common, stills


class TestStills(unittest.TestCase):
    def test_cams_are_public_domain_with_known_rules(self):
        rules = {r["id"] for r in json.loads(
            (Path(__file__).parents[2] / "tools/harness/liveclips/custom-rules.json").read_text())["rules"]}
        cs = stills.cams()
        self.assertEqual(len({c["id"] for c in cs}), len(cs))
        for c in cs:
            self.assertEqual(c["license"]["kind"], "public-domain")
            self.assertIn(c["license"]["kind"], common.LICENSE_KINDS)
            self.assertTrue(set(c["rules"]) <= rules)
            self.assertNotIn("youtu", c["url"])

    def test_new_image_makes_one_clip_and_repeat_makes_none(self):
        with tempfile.TemporaryDirectory() as d:
            clips, tmp = Path(d) / "clips", Path(d) / "tmp"
            clips.mkdir()
            tmp.mkdir()
            cam = stills.cams()[0]

            def fake_fetch(url, dst):
                dst.write_bytes(b"x" * stills.MIN_BYTES)
                return True

            def fake_run(cmd, **kw):
                Path(cmd[-1]).write_bytes(b"mp4")
                return mock.Mock(returncode=0)

            last = {}
            with mock.patch.object(stills, "fetch", fake_fetch), mock.patch.object(stills.subprocess, "run", fake_run):
                self.assertTrue(stills.poll_once(cam, clips, tmp, last))
                self.assertFalse(stills.poll_once(cam, clips, tmp, last))
            sides = list(clips.glob("*.json"))
            self.assertEqual(len(sides), 1)
            s = json.loads(sides[0].read_text())
            self.assertEqual(s["stream"], cam["id"])
            self.assertEqual(s["files"], {"visual": s["id"] + ".mp4"})
            self.assertFalse(s["people"])


if __name__ == "__main__":
    unittest.main()
