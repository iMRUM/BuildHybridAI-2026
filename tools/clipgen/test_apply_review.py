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
        self.assertEqual(rep, {"kept": 1, "wrong": 1, "unusable": 1, "unreviewed": 3, "spare": 0, "retired": 0})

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

    def test_retired_keep_leaves_manifest_and_licences(self):
        review = {"gen-smoke": rv(QUEUE[0], "keep"), "gen-help": rv(QUEUE[1], "keep")}
        m, rows, rep = ar.apply(QUEUE, review, base_manifest(), PROMPTS, "2026-11-22", {},
                                retired={"gen-smoke": "no T3 cadence"})
        self.assertNotIn("gen-smoke", self.ids(m))
        self.assertIn("gen-help", self.ids(m))
        self.assertFalse(any("gen-smoke" in r for r in rows))
        self.assertEqual(rep["retired"], 1)

    def test_licence_rows_of_unqueued_clips_carry_over(self):
        """The Pi's queue is not committed whole: a clip in the manifest but not in this queue keeps its row."""
        text = ("# L\n\n" + ar.P53_SECTION + "\n\nx\n\n" + ar.TABLE
                + "| `audio/gen-p53-owl-1.mp3` | Owl | a | b | c | d |\n"
                + "| `audio/gen-p53-gone.mp3` | Gone | a | b | c | d |\n"
                + "| `audio/gen-smoke.mp3` | Old | a | b | c | d |\n")
        manifest = {"clips": [{"id": "gen-p53-owl-1", "file": ar.PREFIX + "audio/gen-p53-owl-1.mp3"},
                              {"id": "gen-smoke", "file": ar.PREFIX + "audio/gen-smoke.mp3"}]}
        kept = ar.carried_rows(text, manifest, QUEUE)
        self.assertEqual(kept, ["| `audio/gen-p53-owl-1.mp3` | Owl | a | b | c | d |"])

    def test_retired_ids_are_real_queue_ids(self):
        self.assertTrue(ar.RETIRED)
        self.assertTrue(all(i.startswith("gen-p45-smoke-") for i in ar.RETIRED))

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

    # --- P53: sampled clips need Keep only if reviewed; unreviewed ones are trusted; Wrong/Unusable never enter.
    @staticmethod
    def p53q(n_pos, n_neg, sampled=()):
        out = []
        for pos, n in ((True, n_pos), (False, n_neg)):
            for i in range(n):
                name = f"p53-r-{'p' if pos else 'n'}{i}-0"
                out.append(q(f"gen-{name}-1", f"visual/gen-{name}-1.jpg", "still", name, {"turtle-hatched": pos},
                             p53=True, sampled=f"gen-{name}-1" in sampled))
        return out

    @staticmethod
    def p53prompts(queue):
        return {**PROMPTS, **{e["source"]: {"name": e["source"], "kind": "still", "prompt": "Hatchlings on sand."}
                              for e in queue}}

    def apply53(self, queue, review):
        return ar.apply(QUEUE + queue, review, base_manifest(), self.p53prompts(queue), "2026-11-22", {})

    def test_p53_unreviewed_trusted_p45_not(self):
        m, _, rep = self.apply53(self.p53q(2, 2), {})
        ids = self.ids(m)
        self.assertIn("gen-p53-r-p0-0-1", ids)
        self.assertNotIn("gen-smoke", ids)
        self.assertEqual(rep["trusted"], 4)

    def test_p53_sampled_needs_keep(self):
        # Spec: a sampled clip enters only with the owner's Keep; only unsampled clips are trusted.
        queue = self.p53q(2, 2, sampled={"gen-p53-r-p0-0-1", "gen-p53-r-n0-0-1"})
        m, _, rep = self.apply53(queue, {"gen-p53-r-n0-0-1": rv(queue[2], "keep")})
        ids = self.ids(m)
        self.assertNotIn("gen-p53-r-p0-0-1", ids)
        self.assertIn("gen-p53-r-n0-0-1", ids)
        p45_unreviewed = self.apply53([], {})[2]["unreviewed"]
        self.assertEqual((rep["unreviewed"] - p45_unreviewed, rep["kept"], rep["trusted"]), (1, 1, 2))

    def test_p53_wrong_and_unusable_excluded(self):
        queue = self.p53q(2, 2, sampled={"gen-p53-r-p0-0-1"})
        review = {"gen-p53-r-p0-0-1": rv(queue[0], "wrong"), "gen-p53-r-n1-0-1": rv(queue[3], "unusable")}
        m, _, rep = self.apply53(queue, review)
        self.assertNotIn("gen-p53-r-p0-0-1", self.ids(m))
        self.assertNotIn("gen-p53-r-n1-0-1", self.ids(m))
        self.assertEqual((rep["wrong"], rep["unusable"], rep["trusted"]), (1, 1, 2))

    def test_p53_cap_per_rule_keeps_reviewed_first(self):
        queue = self.p53q(27, 1)
        last = queue[26]
        m, _, rep = self.apply53(queue, {last["id"]: rv(last, "keep")})
        pos = [c for c in m["clips"] if c["labels"].get("turtle-hatched") is True]
        self.assertEqual(len(pos), 25)
        self.assertIn(last["id"], [c["id"] for c in pos])
        self.assertEqual(rep["capped"], 2)

    def test_p53_licence_rows_get_own_section(self):
        queue = self.p53q(1, 0)
        _, rows, _ = self.apply53(queue, {"gen-smoke": rv(QUEUE[0], "keep")})
        text = "# Licences\n\n| a | b |\n"
        for _ in range(2):
            text = ar.licence_text(text, rows)
        self.assertEqual(text.count("## Generated (P45)"), 1)
        self.assertEqual(text.count("## Generated (P53)"), 1)
        p45, p53 = text.split("## Generated (P53)")
        self.assertIn("gen-smoke.mp3", p45)
        self.assertIn("gen-p53-r-p0-0-1.jpg", p53)
        self.assertNotIn("gen-p53", p45)

    def test_admitted_files_lists_p45_kept_and_p53(self):
        queue = self.p53q(1, 1)
        m, _, _ = self.apply53(queue, {"gen-smoke": rv(QUEUE[0], "keep")})
        self.assertEqual(ar.admitted_files(m, QUEUE + queue),
                         ["audio/gen-smoke.mp3", "visual/gen-p53-r-p0-0-1.jpg", "visual/gen-p53-r-n0-0-1.jpg"])

    def test_entries_from_another_branch_are_left_alone(self):
        foreign = q("gen-p45t-x", "visual/gen-p45t-x.jpg", "still", "p45t-x", {"stove-left-on": True})
        man = base_manifest()
        man["clips"].append({"id": "gen-p45t-x", "file": "tools/harness/clips/visual/gen-p45t-x.jpg",
                             "modality": "visual", "labels": {"stove-left-on": True}})
        queue = ar.own_entries(QUEUE + [foreign], PROMPTS)
        self.assertEqual(queue, QUEUE)
        m, _, _ = ar.apply(queue, {"gen-p45t-x": rv(foreign, "keep")}, man, PROMPTS, "2026-11-22", {})
        self.assertIn("gen-p45t-x", self.ids(m))  # kept as the manifest had it, not re-admitted or dropped
        self.assertNotIn("visual/gen-p45t-x.jpg", ar.admitted_files(m, queue))


if __name__ == "__main__":
    unittest.main()
