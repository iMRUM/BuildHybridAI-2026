"""Per-rule label counts of the Pi's clips (shown by livecap.sh status). Run: python3 -m livecap.stats"""
import json
from collections import Counter

from . import common
from .label import MAX_ATTEMPTS, load_sides


def counts(sides: list[dict]) -> dict:
    rules: dict[str, dict] = {}
    for s in sides:
        for k, v in s.get("labels", {}).items():
            r = rules.setdefault(k, {"pos": 0, "neg": 0, "unsure": 0})
            r["pos" if v is True else "neg" if v is False else "unsure"] += 1
    labelled = sum(1 for s in sides if "labels" in s)
    failed = sum(1 for s in sides if "labels" not in s and s.get("attempts", 0) >= MAX_ATTEMPTS)
    return {"rules": rules, "clips": len(sides), "labelled": labelled, "failed": failed,
            "pending": len(sides) - labelled - failed}


def main() -> None:
    sides = load_sides(common.home() / "clips")
    c = counts(sides)
    print(f"clips {c['clips']}: labelled {c['labelled']}, pending {c['pending']}, failed {c['failed']}; "
          f"people visible {sum(1 for s in sides if s.get('people_visible'))}")
    for k, r in sorted(c["rules"].items()):
        print(f"  {k:22} pos {r['pos']:4}  neg {r['neg']:4}  unsure {r['unsure']:4}")
    print("  per stream:", json.dumps(dict(Counter(s.get("stream") for s in sides))))


if __name__ == "__main__":
    main()
