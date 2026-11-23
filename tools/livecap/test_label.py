import json
import tempfile
import unittest
from datetime import datetime
from pathlib import Path

from livecap import common, label, oracle

RULES = [{"id": "bird-on-nest", "modality": "visual", "detect": "A bird is on the nest"},
         {"id": "birdsong", "modality": "audio", "detect": "Birds are singing"}]
BEFORE = datetime.fromisoformat("2026-11-23T08:00:00-08:00")
AFTER = datetime.fromisoformat("2026-11-23T23:59:00-08:00")


def reply(obj, finish="STOP"):
    return {"candidates": [{"finishReason": finish, "content": {"parts": [{"text": json.dumps(obj)}]}}],
            "usageMetadata": {"totalTokenCount": 900}}


GOOD = {"rules": {"bird-on-nest": {"match": True, "reason": "eagle on nest"},
                  "birdsong": {"match": "unsure", "reason": "wind"}}, "people_visible": False}


class ParseTest(unittest.TestCase):
    def test_accepts_a_good_reply(self):
        out = oracle.parse(reply(GOOD), ["bird-on-nest", "birdsong"])
        self.assertEqual(out["labels"], {"bird-on-nest": True, "birdsong": "unsure"})
        self.assertEqual(out["reasons"]["bird-on-nest"], "eagle on nest")
        self.assertIs(out["people_visible"], False)

    def test_rejects_truncated_json(self):
        r = {"candidates": [{"finishReason": "MAX_TOKENS", "content": {"parts": [{"text": '{"rules": {"bird'}]}}]}
        with self.assertRaises(oracle.OracleError):
            oracle.parse(r, ["bird-on-nest"])

    def test_rejects_a_missing_rule(self):
        with self.assertRaisesRegex(oracle.OracleError, "birdsong"):
            oracle.parse(reply({"rules": {"bird-on-nest": {"match": True, "reason": ""}}, "people_visible": False}),
                         ["bird-on-nest", "birdsong"])

    def test_rejects_a_blocked_reply(self):
        with self.assertRaisesRegex(oracle.OracleError, "SAFETY"):
            oracle.parse({"candidates": [{"finishReason": "SAFETY"}]}, ["bird-on-nest"])
        with self.assertRaises(oracle.OracleError):
            oracle.parse({"promptFeedback": {"blockReason": "OTHER"}}, ["bird-on-nest"])

    def test_rejects_a_non_boolean_people_flag(self):
        bad = dict(GOOD, people_visible="maybe")
        with self.assertRaises(oracle.OracleError):
            oracle.parse(reply(bad), ["bird-on-nest", "birdsong"])


class BuildRequestTest(unittest.TestCase):
    def test_sends_every_rule_and_media_part_and_asks_for_json(self):
        req = oracle.build_request(RULES, [(b"vid", "video/mp4"), (b"aud", "audio/mpeg")])
        parts = req["contents"][0]["parts"]
        self.assertEqual([p["inlineData"]["mimeType"] for p in parts if "inlineData" in p], ["video/mp4", "audio/mpeg"])
        text = " ".join(p.get("text", "") for p in parts)
        self.assertIn("bird-on-nest", text)
        self.assertIn("Birds are singing", text)
        self.assertEqual(req["generationConfig"]["responseMimeType"], "application/json")


class LabelOneTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.clips = Path(self.tmp.name)
        (self.clips / "c1.mp4").write_bytes(b"v")
        (self.clips / "c1.mp3").write_bytes(b"a")
        self.side = {"id": "c1", "rules": ["bird-on-nest", "birdsong"], "files": {"visual": "c1.mp4", "audio": "c1.mp3"}}

    def tearDown(self):
        self.tmp.cleanup()

    def test_no_call_after_the_cutoff(self):
        calls = []
        out = label.label_one(dict(self.side), self.clips, RULES, lambda req: calls.append(req) or reply(GOOD), AFTER)
        self.assertIsNone(out)
        self.assertEqual(calls, [])

    def test_labels_a_clip(self):
        out = label.label_one(dict(self.side), self.clips, RULES, lambda req: reply(GOOD), BEFORE)
        self.assertEqual(out["labels"], {"bird-on-nest": True, "birdsong": "unsure"})
        self.assertIs(out["people_visible"], False)
        self.assertEqual(out["attempts"], 1)
        self.assertNotIn("error", out)

    def test_third_failure_marks_error_and_stops_retrying(self):
        def boom(req):
            raise oracle.OracleError("bad json")
        side = dict(self.side)
        for _ in range(3):
            side = label.label_one(side, self.clips, RULES, boom, BEFORE)
        self.assertEqual(side["attempts"], 3)
        self.assertIn("bad json", side["error"])
        self.assertTrue(label.done(side))
        self.assertNotIn("labels", side)


class AuthExpiryTest(LabelOneTest):
    def test_expired_token_propagates_without_an_attempt(self):
        def expired(req):
            raise oracle.AuthExpired("HTTP 401")
        with self.assertRaises(oracle.AuthExpired):
            label.label_one(dict(self.side), self.clips, RULES, expired, BEFORE)

    def test_clips_that_failed_only_on_401_are_retried(self):
        self.assertFalse(label.done({"attempts": 3, "error": "HTTP 401: {expired}"}))
        self.assertTrue(label.done({"attempts": 3, "error": "bad JSON"}))


class SampleTest(unittest.TestCase):
    def clips(self, pos, neg):
        return ([{"id": f"p{i}", "labels": {"r": True}} for i in range(pos)] +
                [{"id": f"n{i}", "labels": {"r": False}} for i in range(neg)] +
                [{"id": "u", "labels": {"r": "unsure"}}, {"id": "other", "labels": {"x": True}}])

    def test_at_least_five_with_both_sides(self):
        s = label.sample(self.clips(3, 10), "r")
        self.assertGreaterEqual(len(s), 5)
        self.assertTrue(any(i.startswith("p") for i in s) and any(i.startswith("n") for i in s))
        self.assertNotIn("u", s)
        self.assertNotIn("other", s)

    def test_about_a_fifth_and_deterministic(self):
        s = label.sample(self.clips(100, 100), "r")
        self.assertTrue(28 <= len(s) <= 52, len(s))
        self.assertEqual(s, label.sample(self.clips(100, 100), "r"))

    def test_stable_as_clips_arrive(self):
        before = label.sample(self.clips(100, 100), "r")
        after = label.sample(self.clips(150, 150), "r")
        self.assertTrue(before <= after)


class QueueTest(unittest.TestCase):
    def test_visual_and_audio_entries_with_boolean_labels_only(self):
        side = {"id": "c1", "room": "Nest", "stream": "s", "captured_utc": "2026-11-22T20:00:00+00:00",
                "files": {"visual": "c1.mp4", "audio": "c1.mp3"},
                "labels": {"bird-on-nest": True, "birdsong": False}, "reasons": {"bird-on-nest": "x", "birdsong": "y"}}
        rules = {r["id"]: r for r in RULES}
        entries = label.queue_entries(side, rules, sampled={"c1"}, flags={"c1-audio": "cloud said yes"})
        self.assertEqual([(e["id"], e["kind"], e["labels"]) for e in entries],
                         [("c1", "video", {"bird-on-nest": True}), ("c1-audio", "audio", {"birdsong": False})])
        self.assertTrue(entries[0]["sampled"])
        self.assertEqual(entries[1]["flag"], "cloud said yes")

    def test_unsure_rules_are_left_out(self):
        side = {"id": "c2", "room": "Nest", "stream": "s", "captured_utc": "t", "files": {"visual": "c2.mp4"},
                "labels": {"bird-on-nest": "unsure"}, "reasons": {}}
        self.assertEqual(label.queue_entries(side, {r["id"]: r for r in RULES}, set(), {}), [])


class NetworkErrorTest(unittest.TestCase):
    def test_connection_errors_are_retried_not_counted(self):
        import urllib.error
        import urllib.request
        real = urllib.request.urlopen
        try:
            for exc in (urllib.error.URLError("dns"), TimeoutError("slow"), ConnectionResetError("reset")):
                def boom(*a, exc=exc, **k):
                    raise exc
                urllib.request.urlopen = boom
                with self.assertRaises(oracle.RateLimited):
                    oracle.call({"contents": []}, "tok")
        finally:
            urllib.request.urlopen = real


if __name__ == "__main__":
    unittest.main()


def side_from(src, kind="public-domain"):
    return {"id": src, "license": {"kind": kind, "source": src}}


class PriorityTest(unittest.TestCase):
    YT = side_from("https://www.youtube.com/watch?v=x")
    YT_PD = side_from("https://youtu.be/y", "public-domain")
    NPS = side_from("https://www.nps.gov/cam.jpg")
    COMMONS = side_from("https://commons.wikimedia.org/x.webm", "cc-by-sa")
    SCORED = side_from("https://example.org/live", "scored-only")

    def test_allowed_needs_a_free_license_and_no_youtube(self):
        self.assertTrue(common.allowed(self.NPS))
        self.assertTrue(common.allowed(self.COMMONS))
        self.assertFalse(common.allowed(self.YT_PD))
        self.assertFalse(common.allowed(self.SCORED))
        self.assertFalse(common.allowed({"id": "x"}))

    def test_allowed_clips_only_while_any_wait(self):
        todo = [self.YT, self.NPS, self.SCORED, self.COMMONS, self.YT_PD]
        self.assertEqual(label.pick_batch(todo, 10), [self.NPS, self.COMMONS])

    def test_unallowed_clips_once_no_allowed_clip_waits(self):
        self.assertEqual(label.pick_batch([self.YT, self.SCORED, self.YT_PD], 2), [self.YT, self.SCORED])
