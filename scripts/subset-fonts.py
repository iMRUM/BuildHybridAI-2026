#!/usr/bin/env python3
"""Subset the Lamplight fonts to Latin and write WOFF2 files for the web app (P40).

Sources: docs/design/fonts/*.ttf (SIL OFL 1.1, from google/fonts). Output: web/public/fonts/, with
each font's OFL licence copied next to it. Variable axes and OpenType features (tnum, zero, ...) are
kept. Needs fontTools and brotli: pip install fonttools brotli. Re-run after changing a source font.
"""
import shutil
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "docs/design/fonts"
OUT = ROOT / "web/public/fonts"
FONTS = ["Literata", "AtkinsonHyperlegibleNext"]
# Basic Latin + Latin-1, common typographic punctuation, euro, trademark, arrows, minus.
UNICODES = (
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,"
    "U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+2026"
)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name in FONTS:
        src = SRC / f"{name}.ttf"
        dst = OUT / f"{name}.woff2"
        options = subset.Options()
        options.flavor = "woff2"
        options.layout_features = ["*"]
        options.name_IDs = ["*"]
        options.notdef_outline = True
        font = TTFont(src)
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=subset.parse_unicodes(UNICODES))
        subsetter.subset(font)
        font.flavor = "woff2"
        font.save(dst)
        shutil.copyfile(SRC / f"OFL-{name}.txt", OUT / f"OFL-{name}.txt")
        axes = [f"{a.axisTag} {a.minValue:g}-{a.maxValue:g}" for a in font["fvar"].axes] if "fvar" in font else []
        print(f"{dst.relative_to(ROOT)}: {src.stat().st_size // 1024} KB -> {dst.stat().st_size // 1024} KB; axes {axes}")


if __name__ == "__main__":
    main()
