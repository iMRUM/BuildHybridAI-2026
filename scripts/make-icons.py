#!/usr/bin/env python3
"""Render the app icons (P40): docs/design/mark.svg centred on walnut #1b1510, mark at ~62% of the
icon so maskable cropping keeps the ring handle. Needs cairosvg and Pillow."""
import io
from pathlib import Path

import cairosvg
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MARK = (ROOT / "docs/design/mark.svg").read_bytes()
BG = (0x1B, 0x15, 0x10, 255)

for size in (192, 512):
    inner = round(size * 0.62)
    png = cairosvg.svg2png(bytestring=MARK, output_width=inner, output_height=inner)
    mark = Image.open(io.BytesIO(png)).convert("RGBA")
    icon = Image.new("RGBA", (size, size), BG)
    off = (size - inner) // 2
    icon.alpha_composite(mark, (off, off))
    out = ROOT / f"web/public/icons/icon-{size}.png"
    icon.convert("RGB").save(out, optimize=True)
    print(out.relative_to(ROOT), out.stat().st_size, "bytes")
