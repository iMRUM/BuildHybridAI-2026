import unittest

from livecap import stats


class CountsTest(unittest.TestCase):
    def test_counts_per_rule_and_unlabelled(self):
        sides = [{"labels": {"a": True, "b": False}}, {"labels": {"a": "unsure"}}, {"error": "x", "attempts": 3}, {}]
        c = stats.counts(sides)
        self.assertEqual(c["rules"], {"a": {"pos": 1, "neg": 0, "unsure": 1}, "b": {"pos": 0, "neg": 1, "unsure": 0}})
        self.assertEqual((c["clips"], c["labelled"], c["failed"], c["pending"]), (4, 2, 1, 1))


if __name__ == "__main__":
    unittest.main()
