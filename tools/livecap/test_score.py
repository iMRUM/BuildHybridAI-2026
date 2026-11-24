import contextlib
import io
import json
import os
import tempfile
import unittest
from pathlib import Path

from livecap import score


def row(cid, rule, label, match, conf=0.9, ok=True, gate=None, lat=1000):
    r = {"clipId": cid, "ruleId": rule, "label": label, "costUsd": 0.001,
         "result": {"ok": ok, "match": match, "confidence": conf, "latencyMs": lat}}
    if gate is not None:
        r["gate"] = {"triggered": gate}
    return r


class RelabelTest(unittest.TestCase):
    def test_keep_wrong_and_unusable(self):
        rows = [row("live-a", "bird-on-nest", False, True), row("live-b", "bird-on-nest", True, True),
                row("live-c", "bird-on-nest", True, False), row("live-d", "bird-on-nest", False, False)]
        v = {"a": {"verdict": "wrong"}, "b": {"verdict": "keep"}, "c": {"verdict": "unusable"}}
        out, n = score.relabel(rows, v)
        self.assertEqual({r["clipId"]: r["label"] for r in out}, {"live-a": True, "live-b": True, "live-d": False})
        self.assertEqual(n, {"reviewed": 3, "flipped": 1, "dropped": 1})

    def test_wrong_flips_only_the_named_rule(self):
        rows = [row("live-a", "bird-on-nest", False, True), row("live-a", "night-scene", True, True)]
        out, _ = score.relabel(rows, {"a": {"verdict": "wrong", "note": "there is a bird on the nest"}})
        self.assertEqual({r["ruleId"]: r["label"] for r in out}, {"bird-on-nest": True, "night-scene": True})

    def test_unnamed_wrong_on_two_rules_drops_the_clip(self):
        rows = [row("live-a", "bird-on-nest", False, True), row("live-a", "night-scene", True, True)]
        out, n = score.relabel(rows, {"a": {"verdict": "wrong"}})
        self.assertEqual(out, [])
        self.assertEqual(n["dropped"], 1)


class CorrectManifestTest(unittest.TestCase):
    def test_flips_and_drops_entries(self):
        m = {"clips": [{"id": "live-a", "labels": {"birdsong": False}}, {"id": "live-b", "labels": {"birdsong": True}},
                       {"id": "live-c", "labels": {"birdsong": True}}]}
        out, dropped = score.correct_manifest(m, {"a": {"verdict": "wrong"}, "b": {"verdict": "unusable"}})
        self.assertEqual([(c["id"], c["labels"]["birdsong"]) for c in out["clips"]], [("live-a", True), ("live-c", True)])
        self.assertEqual([c["id"] for c in dropped], ["live-b"])


class ApplyTest(unittest.TestCase):
    def test_relative_path_deletes_dropped_media_and_license_line(self):
        with tempfile.TemporaryDirectory() as t:
            live = Path(t, "tools/harness/liveclips")
            (live / "audio").mkdir(parents=True)
            (live / "audio/b.mp3").write_bytes(b"x")
            (live / "LICENSES.md").write_text("| `audio/a.mp3` | x |\n| `audio/b.mp3` | y |\n")
            clips = [{"id": "live-a", "file": "tools/harness/liveclips/audio/a.mp3", "labels": {"birdsong": False}},
                     {"id": "live-b", "file": "tools/harness/liveclips/audio/b.mp3", "labels": {"birdsong": True}}]
            (live / "manifest.json").write_text(json.dumps({"clips": clips}))
            Path(t, "review.json").write_text(json.dumps({"b": {"verdict": "unusable"}}))
            cwd = os.getcwd()
            os.chdir(t)
            try:
                with contextlib.redirect_stdout(io.StringIO()):
                    score.apply(Path("review.json"), Path("tools/harness/liveclips"))
            finally:
                os.chdir(cwd)
            self.assertFalse((live / "audio/b.mp3").exists())
            self.assertEqual((live / "LICENSES.md").read_text(), "| `audio/a.mp3` | x |\n")
            self.assertEqual([c["id"] for c in json.loads((live / "manifest.json").read_text())["clips"]], ["live-a"])


class ScoreTest(unittest.TestCase):
    def test_heartbeat_rule_ignores_untriggered_gate(self):
        r = row("live-e", "birdsong", True, True, gate=False)
        self.assertEqual(score.decide(r, 0.5), "dismissed")
        self.assertEqual(score.decide(r, 0.5, {"birdsong"}), "confirmed")
        st = score.score([r], {}, set(), heartbeat_rules={"birdsong"})[0]
        self.assertEqual((st["tp"], st["fn"]), (1, 0))

    def test_counts_threshold_gate_and_errors(self):
        rows = [row("live-a", "r", True, True), row("live-b", "r", False, True),
                row("live-c", "r", True, True, conf=0.4), row("live-d", "r", False, False),
                row("live-e", "s", True, True, gate=False), row("live-f", "r", True, True, ok=False)]
        st = {s["rule"]: s for s in score.score(rows, {"r": 0.5}, committed={"live-a"})}
        r = st["r"]
        self.assertEqual((r["tp"], r["fp"], r["fn"], r["tn"], r["errors"]), (1, 1, 1, 1, 1))
        self.assertEqual((r["committed"], r["local"]), (1, 4))
        self.assertEqual(r["precision"], 0.5)
        self.assertEqual(st["s"]["fn"], 1)  # the gate did not fire: the app never asks the cloud

    def test_markdown_has_one_row_per_rule(self):
        md = score.markdown(score.score([row("live-a", "r", True, True)], {}, set()), {})
        self.assertEqual(len(md.splitlines()), 3)
        self.assertIn("n too small", md)


if __name__ == "__main__":
    unittest.main()
