"""Tests for apply_review.py (P45): python3 -m unittest tools/clipgen/test_apply_review.py"""
import copy, sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import apply_review as ar  # noqa: E402

AUD = {"smoke-alarm": True, "baby-crying": False, "glass-breaking": False, "call-for-help": False}
PROMPTS = {
    "smoke": {"name": "smoke", "kind": "audio", "prompt": "A smoke alarm beeping."},
    "help": {"name": "help", "kind": "tts", "voice": "Kore", "prompt": "Shout: Help!"},
    "hob": {"name": "hob", "kind": "still", "variants": 2, "prompt": "A hob glowing."},
    "fall9": {"name": "fall9", "prompt": "An adult falls.", "frames": {"startSec": 4, "count": 3, "spacingMs": 800}},
    "far": {"name": "far", "derive": {"from": "help", "volume": 0.25, "noise": 0.3}},
}


def q(id, file, kind, source, labels, **kw):
    return {"id": id, "file": file, "kind": kind, "batch": "b", "prompt": "p", "labels": labels, "room": "Kitchen",
            "source": source, **kw}


QUEUE = [
    q("gen-smoke", "audio/gen-smoke.mp3", "audio", "smoke", AUD),
    q("gen-help", "audio/gen-help.mp3", "audio", "help", dict(AUD, **{"smoke-alarm": False, "call-for-help": True})),
    q("gen-hob-1", "visual/gen-hob-1.jpg", "still", "hob", {"stove-left-on": True}, unattended=True),
    q("gen-hob-2", "visual/gen-hob-2.jpg", "still", "hob", {"stove-left-on": True}, unattended=True),
    q("gen-fall9", "visual/gen-fall9.mp4", "video", "fall9", {"person-fallen": True},
      frames={"startSec": 4, "count": 3, "spacingMs": 800}),
    q("gen-far", "audio/gen-far.mp3", "audio", "far", dict(AUD, **{"smoke-alarm": False, "call-for-help": True})),
]


def rv(entry, verdict):
    return {"verdict": verdict, "note": "", "labels": entry["labels"], "at": "2026-11-22T10:00:00+00:00"}


def base_manifest():
    return {"clips": [
        {"id": "candle-blue", "file": "tools/harness/clips/visual/candle-blue.mp4", "modality": "visual",
         "labels": {"unattended-fire": True}, "room": "Living room", "unattended": True,
         "frames": {"startSec": 0.5, "count": 3, "spacingMs": 500}},
        {"id": "led-candle-1", "file": "tools/harness/clips/visual/led-candle-1.mp4", "modality": "visual",
         "labels": {"unattended-fire": False}, "room": "Living room",
         "frames": {"startSec": 0.5, "count": 3, "spacingMs": 500}},
    ]}


class ApplyReview(unittest.TestCase):
    def run_apply(self, review, manifest=None, cross=None):
        return ar.apply(QUEUE, review, manifest or base_manifest(), PROMPTS, "2026-11-22", cross or {})

    def ids(self, m):
        return [c["id"] for c in m["clips"]]

    def test_only_keep_enters(self):
        review = {"gen-smoke": rv(QUEUE[0], "keep"), "gen-help": rv(QUEUE[1], "wrong"), "gen-fall9": rv(QUEUE[4], "unusable")}
        m, rows, rep = self.run_apply(review)
        self.assertEqual(self.ids(m), ["candle-blue", "led-candle-1", "gen-smoke"])
        e = m["clips"][-1]
        self.assertEqual(e["file"], "tools/harness/clips/audio/gen-smoke.mp3")
        self.assertEqual(e["modality"], "audio")
        self.assertEqual(e["labels"], AUD)
        self.assertNotIn("frames", e)
        self.assertTrue(e["note"].startswith("synthetic (veo-3.1-fast-generate-001)"))
        self.assertEqual(rep, {"kept": 1, "wrong": 1, "unusable": 1, "unreviewed": 3, "spare": 0})

    def test_video_carries_frames_and_unattended(self):
        m, _, _ = self.run_apply({"gen-fall9": rv(QUEUE[4], "keep"), "gen-hob-1": rv(QUEUE[2], "keep")})
        by = {c["id"]: c for c in m["clips"]}
        self.assertEqual(by["gen-fall9"]["frames"], {"startSec": 4, "count": 3, "spacingMs": 800})
        self.assertEqual(by["gen-fall9"]["modality"], "visual")
        self.assertEqual(by["gen-hob-1"]["unattended"], True)
        self.assertNotIn("frames", by["gen-hob-1"])

    def test_one_variant_per_still(self):
        m, rows, rep = self.run_apply({"gen-hob-1": rv(QUEUE[2], "keep"), "gen-hob-2": rv(QUEUE[3], "keep")})
        self.assertEqual([i for i in self.ids(m) if i.startswith("gen-hob")], ["gen-hob-1"])
        self.assertEqual(rep["spare"], 1)

    def test_stale_labels_skipped(self):
        stale = rv(QUEUE[0], "keep")
        stale["labels"] = dict(AUD, **{"smoke-alarm": False})
        m, _, rep = self.run_apply({"gen-smoke": stale})
        self.assertNotIn("gen-smoke", self.ids(m))
        self.assertEqual(rep["unreviewed"], 6)

    def test_idempotent(self):
        review = {"gen-smoke": rv(QUEUE[0], "keep"), "gen-help": rv(QUEUE[1], "keep")}
        m1, rows1, _ = self.run_apply(review)
        m2, rows2, _ = self.run_apply(review, copy.deepcopy(m1))
        self.assertEqual(m1, m2)
        self.assertEqual(rows1, rows2)

    def test_unkept_generated_entry_removed(self):
        m1, _, _ = self.run_apply({"gen-smoke": rv(QUEUE[0], "keep")})
        m2, _, _ = self.run_apply({"gen-smoke": rv(QUEUE[0], "wrong")}, copy.deepcopy(m1))
        self.assertNotIn("gen-smoke", self.ids(m2))
        self.assertIn("candle-blue", self.ids(m2))

    def test_cross_labels_never_contradict_fire(self):
        cross = {"led-candle-1": {"unattended-fire": False, "fire-attended": False},
                 "candle-blue": {"fire-attended": False, "person-fallen": False}}
        m, _, _ = self.run_apply({}, cross=cross)
        by = {c["id"]: c for c in m["clips"]}
        self.assertEqual(by["led-candle-1"]["labels"], {"unattended-fire": False, "fire-attended": False})
        self.assertEqual(by["candle-blue"]["labels"], {"unattended-fire": True, "person-fallen": False})

    def test_licence_row_per_file(self):
        review = {e["id"]: rv(e, "keep") for e in QUEUE}
        _, rows, _ = self.run_apply(review)
        files = [r.split("|")[1].strip() for r in rows]
        self.assertEqual(files, ["`audio/gen-smoke.mp3`", "`audio/gen-help.mp3`", "`visual/gen-hob-1.jpg`",
                                 "`visual/gen-fall9.mp4`", "`audio/gen-far.mp3`"])
        self.assertIn("gemini-3.1-flash-tts-preview", rows[1])
        self.assertIn("gemini-2.5-flash-image", rows[2])
        self.assertIn("derived from `audio/gen-help.mp3`", rows[4])
        self.assertIn("2026-11-22", rows[0])

    def test_licence_section_replaced(self):
        text = "# Licences\n\n| a | b |\n\n## Generated (P45)\n\nold rows\n"
        out = ar.licence_text(text, ["| `x` | y |"])
        self.assertEqual(out.count("## Generated (P45)"), 1)
        self.assertNotIn("old rows", out)
        self.assertIn("| `x` | y |", out)
        self.assertTrue(out.startswith("# Licences\n\n| a | b |\n"))


if __name__ == "__main__":
    unittest.main()
