import json
import tempfile
import unittest
from pathlib import Path

from livecap import fetch

RULES = [{"id": "bird-on-nest", "modality": "visual"}, {"id": "night-scene", "modality": "visual"},
         {"id": "birdsong", "modality": "audio"}]
PD = {"kind": "public-domain", "source": "https://usgs", "attribution": "USGS", "checked": "c"}
SO = {"kind": "scored-only", "source": "https://yt", "attribution": "Someone", "checked": "c"}


def side(cid, labels, lic=PD, people=False, pv=False, reason="periodic", stream="s1", audio=False):
    files = {"visual": f"{cid}.mp4"}
    if audio:
        files["audio"] = f"{cid}.mp3"
    return {"id": cid, "stream": stream, "room": "Nest", "captured_utc": "2026-11-22T20:00:00+00:00",
            "reason": reason, "rules": list(labels), "license": lic, "people": people, "files": files,
            "labels": labels, "reasons": {}, "people_visible": pv}


class SelectTest(unittest.TestCase):
    def test_caps_hold_and_entries_keep_only_the_rules_they_were_picked_for(self):
        sides = [side(f"c{i}", {"bird-on-nest": i % 3 == 0, "night-scene": i % 2 == 0}) for i in range(200)]
        sel = fetch.select(sides, {}, RULES, cap_pos=10, cap_neg=12)
        for rid in ("bird-on-nest", "night-scene"):
            pos = sum(1 for e in sel if e["labels"].get(rid) is True)
            neg = sum(1 for e in sel if e["labels"].get(rid) is False)
            self.assertEqual((pos, neg), (10, 12), rid)

    def test_drops_errors_unsure_and_unusable(self):
        sides = [side("a", {"bird-on-nest": True}), side("b", {"bird-on-nest": "unsure"}),
                 dict(side("c", {"bird-on-nest": True}), error="x"), side("d", {"bird-on-nest": False})]
        del sides[2]["labels"]
        sel = fetch.select(sides, {"d": {"verdict": "unusable", "note": ""}}, RULES)
        self.assertEqual([e["id"] for e in sel], ["a"])

    def test_wrong_flips_the_only_rule(self):
        sel = fetch.select([side("a", {"bird-on-nest": True})], {"a": {"verdict": "wrong", "note": ""}}, RULES)
        self.assertEqual(sel[0]["labels"], {"bird-on-nest": False})

    def test_wrong_flips_the_rule_named_in_the_note(self):
        s = side("a", {"bird-on-nest": True, "night-scene": False})
        sel = fetch.select([s], {"a": {"verdict": "wrong", "note": "it is night actually"}}, RULES)
        self.assertEqual(sel[0]["labels"], {"bird-on-nest": True, "night-scene": True})

    def test_wrong_with_several_rules_and_no_name_drops_the_entry(self):
        s = side("a", {"bird-on-nest": True, "night-scene": False})
        self.assertEqual(fetch.select([s], {"a": {"verdict": "wrong", "note": "hmm"}}, RULES), [])

    def test_audio_entry_is_separate(self):
        s = side("a", {"bird-on-nest": True, "birdsong": False}, audio=True)
        sel = fetch.select([s], {}, RULES)
        self.assertEqual(sorted((e["id"], e["kind"]) for e in sel), [("a", "video"), ("a-audio", "audio")])

    def test_unknown_rule_raises(self):
        with self.assertRaisesRegex(ValueError, "unknown rule"):
            fetch.select([side("a", {"nope": True})], {}, RULES)


class ClearedTest(unittest.TestCase):
    def test_only_free_license_without_people(self):
        self.assertTrue(fetch.cleared(side("a", {})))
        self.assertFalse(fetch.cleared(side("a", {}, lic=SO)))
        self.assertFalse(fetch.cleared(side("a", {}, people=True)))
        self.assertFalse(fetch.cleared(side("a", {}, pv=True)))
        self.assertFalse(fetch.cleared(dict(side("a", {}), people_visible=None)))

    def test_youtube_is_never_cleared_even_public_domain(self):
        s = side("a", {})
        s["license"] = dict(s["license"], kind="public-domain", source="https://www.youtube.com/watch?v=HggWKlZv9yk")
        self.assertFalse(fetch.cleared(s))


class WriteTest(unittest.TestCase):
    def test_scored_only_and_over_budget_go_local(self):
        with tempfile.TemporaryDirectory() as d:
            media, out = Path(d) / "media", Path(d) / "out"
            media.mkdir()
            out.mkdir()
            sides = [side("pd1", {"bird-on-nest": True}), side("pd2", {"bird-on-nest": False}),
                     side("so1", {"bird-on-nest": True}, lic=SO), side("pv1", {"bird-on-nest": False}, pv=True)]
            for s in sides:
                (media / s["files"]["visual"]).write_bytes(b"x" * 1000)
            sel = fetch.select(sides, {}, RULES)
            fetch.write(sel, media, out, budget_bytes=1500)
            committed = json.loads((out / "manifest.json").read_text())["clips"]
            local = json.loads((out / "manifest.local.json").read_text())["clips"]
            self.assertEqual(len(committed), 1)
            self.assertEqual(len(local), 3)
            c = committed[0]
            self.assertTrue(c["id"].startswith("live-pd"))
            self.assertEqual(c["file"], f"tools/harness/liveclips/visual/{c['id'][5:]}.mp4")
            self.assertEqual(c["frames"], {"startSec": 1, "count": 3, "spacingMs": 2500})
            self.assertTrue((out / "visual" / f"{c['id'][5:]}.mp4").exists())
            self.assertTrue(all(e["file"].startswith("tools/harness/liveclips/local/") for e in local))
            lic = (out / "LICENSES.md").read_text()
            self.assertIn(f"{c['id'][5:]}.mp4", lic)
            self.assertIn("public-domain", lic)
            self.assertNotIn("so1", lic)

    def test_rerun_removes_files_no_longer_selected(self):
        with tempfile.TemporaryDirectory() as d:
            media, out = Path(d) / "media", Path(d) / "out"
            media.mkdir()
            out.mkdir()
            (out / "visual").mkdir()
            (out / "visual" / "old.mp4").write_bytes(b"x")
            fetch.write([], media, out)
            self.assertFalse((out / "visual" / "old.mp4").exists())


if __name__ == "__main__":
    unittest.main()
