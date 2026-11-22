import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from livecap import common

HERE = Path(__file__).resolve().parent
RULES = HERE.parent / "harness" / "liveclips" / "custom-rules.json"


def stream(**kw):
    s = {"id": "a", "url": "https://x", "room": "Nest", "rules": ["bird-on-nest"], "audio": False, "people": False,
         "license": {"kind": "scored-only", "source": "s", "attribution": "a", "checked": "c"}}
    s.update(kw)
    return s


class CutoffTest(unittest.TestCase):
    def test_default_cutoff_is_monday_0845_pt(self):
        self.assertEqual(common.STOP_AT, datetime.fromisoformat("2026-11-23T08:45:00-08:00"))

    def test_past_stop_flips_at_cutoff(self):
        self.assertFalse(common.past_stop(datetime.fromisoformat("2026-11-23T08:44:59-08:00")))
        self.assertTrue(common.past_stop(datetime.fromisoformat("2026-11-23T08:45:00-08:00")))
        self.assertTrue(common.past_stop(datetime(2026, 11, 23, 17, 0, tzinfo=timezone.utc)))


class StreamsTest(unittest.TestCase):
    def load(self, streams):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "s.json"
            p.write_text(json.dumps({"streams": streams}))
            return common.load_streams(p, RULES)

    def test_rejects_duplicate_ids(self):
        with self.assertRaisesRegex(ValueError, "duplicate"):
            self.load([stream(), stream()])

    def test_rejects_unknown_rule(self):
        with self.assertRaisesRegex(ValueError, "unknown rule"):
            self.load([stream(rules=["nope"])])

    def test_rejects_bad_license_kind(self):
        with self.assertRaisesRegex(ValueError, "license"):
            self.load([stream(license={"kind": "mine", "source": "s", "attribution": "a", "checked": "c"})])

    def test_accepts_committed_streams(self):
        streams = common.load_streams(HERE / "streams.json", RULES)
        self.assertGreaterEqual(len(streams), 10)


if __name__ == "__main__":
    unittest.main()
