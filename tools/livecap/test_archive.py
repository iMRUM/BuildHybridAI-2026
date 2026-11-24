import unittest
from pathlib import Path

from livecap import archive, cut


def page(lic="CC BY-SA 4.0", dur=120, media="VIDEO"):
    return {"pageid": 7, "title": "File:Bees.webm",
            "imageinfo": [{"mediatype": media, "duration": dur, "url": "https://upload.wikimedia.org/x/Bees.webm",
                           "descriptionurl": "https://commons.wikimedia.org/wiki/File:Bees.webm",
                           "extmetadata": {"LicenseShortName": {"value": lic},
                                           "Artist": {"value": '<a href="u">Jane &amp; Co</a>'}}}]}


class TestArchive(unittest.TestCase):
    def test_license_kinds(self):
        for short, kind in [("Public domain", "public-domain"), ("PD-USGov", "public-domain"), ("CC0", "cc0"),
                            ("CC BY 3.0", "cc-by"), ("CC BY-SA 3.0 nl", "cc-by-sa"), ("CC BY-SA 4.0", "cc-by-sa"),
                            ("CC BY-NC 2.0", None), ("CC BY-ND 4.0", None), ("GFDL", None), ("", None)]:
            self.assertEqual(archive.license_kind(short), kind, short)

    def test_file_entry_keeps_free_videos_with_attribution(self):
        e = archive.file_entry(page(), "bees-at-hive")
        self.assertEqual(e["license"]["kind"], "cc-by-sa")
        self.assertEqual(e["license"]["attribution"], "Jane & Co")
        self.assertEqual(e["license"]["source"], "https://commons.wikimedia.org/wiki/File:Bees.webm")
        self.assertIn("CC BY-SA 4.0", e["license"]["checked"])

    def test_file_entry_skips_non_free_short_long_and_non_video(self):
        self.assertIsNone(archive.file_entry(page(lic="CC BY-NC 4.0"), "bees-at-hive"))
        self.assertIsNone(archive.file_entry(page(dur=1), "bees-at-hive"))
        self.assertIsNone(archive.file_entry(page(dur=99999), "bees-at-hive"))
        self.assertIsNone(archive.file_entry(page(media="AUDIO"), "bees-at-hive"))

    def test_clip_times(self):
        self.assertEqual(archive.clip_times(2), [])
        self.assertEqual(len(archive.clip_times(20)), 1)
        ts = archive.clip_times(600)
        self.assertEqual(len(ts), archive.MAX_PER_FILE)
        self.assertTrue(all(0 <= t <= 600 - cut.CLIP_S for t in ts))
        self.assertEqual(ts, sorted(set(ts)))
        short = archive.clip_times(5)
        self.assertTrue(len(short) == 1 and short[0] >= 0)

    def test_sidecar_rules_and_license(self):
        e = archive.file_entry(page(), "bees-at-hive")
        s = archive.sidecar(e, 12.5, {"visual": "a.mp4", "audio": "a.mp3"}, True)
        self.assertEqual(s["id"], "commons-bees-at-hive-7-00012")
        self.assertEqual(s["rules"], ["bees-at-hive", "night-scene", "snow-or-rain", "birdsong"])
        self.assertFalse(s["people"])
        self.assertEqual(s["license"]["kind"], "cc-by-sa")
        self.assertTrue(archive.sidecar(archive.file_entry(page(), "people-on-beach"), 0, {}, False)["people"])

    def test_every_query_rule_is_known(self):
        import json
        rules = {r["id"] for r in json.loads(
            (Path(__file__).parents[2] / "tools/harness/liveclips/custom-rules.json").read_text())["rules"]}
        self.assertTrue(set(archive.QUERIES) <= rules)
        for r in archive.QUERIES:
            self.assertTrue(set(archive.rules_for(r, True)) <= rules)

    def test_transcodes_first(self):
        u = "https://upload.wikimedia.org/wikipedia/commons/7/70/A_b.ogv"
        ts = archive.transcodes(u)
        self.assertEqual(ts[0], "https://upload.wikimedia.org/wikipedia/commons/transcoded/7/70/A_b.ogv/A_b.ogv.480p.vp9.webm")
        self.assertEqual(archive.transcodes("https://x/y.webm"), ["https://x/y.webm"])

    def test_strips_url_query_and_keeps_size(self):
        p = page()
        p["imageinfo"][0]["size"] = 123
        self.assertEqual(archive.file_entry(p, "bees-at-hive")["bytes"], 123)
        p = page()
        p["imageinfo"][0]["url"] += "?utm_source=x"
        self.assertEqual(archive.file_entry(p, "bees-at-hive")["url"], "https://upload.wikimedia.org/x/Bees.webm")


if __name__ == "__main__":
    unittest.main()
