import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

from p87_curate import curate  # noqa: E402


def row(clip, rule, label, match, ok=True):
    return {"clipId": clip, "ruleId": rule, "label": label, "result": {"ok": ok, "match": match}}


ALL = lambda _name: True  # noqa: E731


def test_keeps_only_correct_verdicts():
    rows = [
        row("gen-p53-flooding-p0-0", "flooding", True, True),
        row("gen-p53-flooding-p0-1", "flooding", True, False),
        row("gen-p53-flooding-n0-0", "flooding", False, False),
        row("gen-p53-flooding-n0-1", "flooding", False, True),
        row("gen-p53-flooding-n0-2", "flooding", False, False, ok=False),
    ]
    out = curate(rows, ALL)
    assert out["creek"] == ["p53/gen-p53-flooding-p0-0.mp4"]
    assert out["creek-calm"] == ["p53/gen-p53-flooding-n0-0.mp4"]


def test_maps_waves_and_chainsaw():
    rows = [
        row("gen-p53-dangerous-waves-p1-0", "dangerous-waves", True, True),
        row("gen-p53-dangerous-waves-n1-0", "dangerous-waves", False, False),
        row("gen-p53-chainsaw-forest-p0-0", "chainsaw-forest", True, True),
        row("gen-p53-chainsaw-forest-n0-0", "chainsaw-forest", False, False),
    ]
    out = curate(rows, ALL)
    assert out["waves"] == ["p53/gen-p53-dangerous-waves-p1-0.mp4"]
    assert out["waves-calm"] == ["p53/gen-p53-dangerous-waves-n1-0.mp4"]
    assert out["chainsaw"] == ["p53/gen-p53-chainsaw-forest-p0-0.mp3"]
    assert "chainsaw-calm" not in out


def test_skips_missing_files_and_other_rules():
    rows = [
        row("gen-p53-flooding-p0-0-1", "flooding", True, True),  # a still image: no mp4
        row("gen-p53-turtle-hatched-p0-0", "turtle-hatched", True, True),
    ]
    out = curate(rows, lambda name: not name.endswith("-0-1.mp4"))
    assert out["creek"] == []
    assert set(out) == {"creek", "creek-calm", "waves", "waves-calm", "chainsaw"}


def test_caps_at_eight_unique():
    rows = [row(f"gen-p53-flooding-p{i}-0", "flooding", True, True) for i in reversed(range(12))]
    out = curate(rows, ALL)
    assert len(out["creek"]) == 8
    assert len(set(out["creek"])) == 8


def test_excludes_named_clips():
    rows = [row("gen-p53-flooding-p0-0", "flooding", True, True), row("gen-p53-flooding-p1-0", "flooding", True, True)]
    out = curate(rows, ALL, exclude={"gen-p53-flooding-p0-0"})
    assert out["creek"] == ["p53/gen-p53-flooding-p1-0.mp4"]


def test_spreads_across_prompt_variants():
    rows = [row(f"gen-p53-flooding-p{v}-{t}", "flooding", True, True) for v in range(3) for t in range(6)]
    out = curate(rows, ALL)
    variants = [c.split("-p")[-1].split("-")[0] for c in out["creek"]]
    assert sorted(set(variants)) == ["0", "1", "2"]
    assert out["creek"][:3] == ["p53/gen-p53-flooding-p0-0.mp4", "p53/gen-p53-flooding-p1-0.mp4", "p53/gen-p53-flooding-p2-0.mp4"]
