"""Offline tests for tools/clipgen/p53_prompts.py (P53).  python3 -m unittest tools/clipgen/test_p53_prompts.py"""
import json, re, sys, unittest
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import p53_prompts as p  # noqa: E402

RULES = {r["id"]: r for r in json.loads((HERE.parent / "harness" / "clips" / "custom-rules.json").read_text())["rules"]}
# The rules P53 generates prompts for, pinned so the generator cannot drop one quietly.
P53_RULES = {"turtle-hatched", "dangerous-waves", "wildfire-smoke", "animal-in-field", "flooding", "plants-wilting",
             "chainsaw-forest", "frogs-calling"}
BANNED = re.compile(r"\b(logos?|brands?|text|signs?|child|children|kids?)\b", re.I)


class P53Prompts(unittest.TestCase):
    def setUp(self):
        self.e = p.build_entries()

    def test_names_unique_and_prefixed(self):
        names = [x["name"] for x in self.e]
        self.assertEqual(len(names), len(set(names)))
        self.assertTrue(all(n.startswith("p53-") for n in names))

    def test_p53_rules_are_known(self):
        # P53 keys on its own rules (p.RULES); other items add rules to the shared file (P92: classroom-collapsed).
        self.assertEqual(set(p.RULES), P53_RULES)
        self.assertLessEqual(P53_RULES, set(RULES))

    def test_one_known_label_each(self):
        for x in self.e:
            self.assertEqual(len(x["labels"]), 1, x["name"])
            self.assertIn(next(iter(x["labels"])), RULES, x["name"])

    def test_round1_floor_and_distinct_total(self):
        r1, allp = defaultdict(lambda: [0, 0]), defaultdict(set)
        for x in self.e:
            rid, v = next(iter(x["labels"].items()))
            allp[rid].add(x["prompt"])
            if x["batch"].startswith("p53-"):
                r1[rid][0 if v else 1] += 1
        for rid in p.RULES:
            self.assertGreaterEqual(r1[rid][0], 14, rid)
            self.assertGreaterEqual(r1[rid][1], 20, rid)
            self.assertGreaterEqual(len(allp[rid]), 34, rid)

    def test_kinds_match_modality(self):
        for x in self.e:
            mod = RULES[next(iter(x["labels"]))]["modality"]
            self.assertEqual(x["kind"] == "audio", mod == "audio", x["name"])
            self.assertIn(x["kind"], ("still", "video", "audio"))
            self.assertIn(x["batch"], tuple(f"{r}-{k}" for r in ("p53", "p53r2", "p53r3") for k in ("still", "video", "audio")))
            self.assertTrue(x["batch"].endswith(x["kind"]), x["name"])
            if x["kind"] == "video":
                self.assertEqual(x["frames"], {"startSec": 1, "count": 4, "spacingMs": 1500})

    def test_round3_extends_every_rule(self):
        per = defaultdict(lambda: defaultdict(set))
        for x in self.e:
            per[next(iter(x["labels"]))][x["batch"].split("-")[0]].add(x["prompt"])
        for rid in p.RULES:
            self.assertGreaterEqual(len(per[rid]["p53r3"]), 12 * 17, rid)
            self.assertGreater(len(per[rid]["p53r3"]), len(per[rid]["p53"]) + len(per[rid]["p53r2"]), rid)

    def test_round1_video_budget(self):
        self.assertLessEqual(sum(1 for x in self.e if x["batch"] == "p53-video"), 110)

    def test_no_banned_words(self):
        for x in self.e:
            self.assertIsNone(BANNED.search(x["prompt"]), (x["name"], x["prompt"]))

    def test_merge_idempotent_and_keeps_others(self):
        others = [{"name": "fall", "prompt": "x"}, {"name": "p45-a", "prompt": "y"}]
        stale = [{"name": "p53-old", "prompt": "gone"}]
        once = p.merge(others + stale)
        self.assertEqual(once[:2], others)
        self.assertNotIn("p53-old", [x["name"] for x in once])
        self.assertEqual(p.merge(once), once)


if __name__ == "__main__":
    unittest.main()
