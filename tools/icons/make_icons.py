#!/usr/bin/env python3
"""P128: make Hearthguard's app icon PNGs from the generated source image.

Run from the repo root:  python3 -I tools/icons/make_icons.py [--check]

The source (assets/generated/P128/appIcon.png) is a peach felt tile with a phone and
signal arcs, on a peach background with a drop shadow. Outputs in web/public/icons/:

- icon-512.png, icon-192.png  manifest "any" (and the push icon): the tile alone,
                              rounded corners on transparency, so no square frame.
- icon-512-maskable.png       full-bleed; the artwork sits inside the 80% safe-zone
                              circle (radius 0.4 x size) so a circle mask never clips it.
- apple-touch-icon.png        180 px, full-bleed and opaque (iOS draws alpha as black
                              and rounds the corners itself).

--check verifies the outputs instead of writing them, and exits 1 on a problem.
"""
import argparse
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

TILE_L = 200  # tile fill is ~216 luminance, the outer background ~175-191
INK_L = 170  # outline and arc pixels inside the tile are darker than this
INK_RB = 110  # ... and more saturated (red minus blue) than the felt's shaded rim
MASKABLE_SAFE = 0.4 * 0.97  # safe-zone radius / size, with a small margin
APPLE_SAFE = 0.44


def tile_bbox(L: Image.Image) -> tuple[int, int, int, int]:
    """Bounding box of the tile, from the centre row and column."""
    w, h = L.size
    row = [L.getpixel((x, h // 2)) for x in range(w)]
    col = [L.getpixel((w // 2, y)) for y in range(h)]
    left = next(x for x in range(w) if row[x] > TILE_L)
    right = next(x for x in range(w - 1, -1, -1) if row[x] > TILE_L)
    top = next(y for y in range(h) if col[y] > TILE_L)
    bottom = next(y for y in range(h - 1, -1, -1) if col[y] > TILE_L)
    return left, top, right + 1, bottom + 1


def corner_radius(L: Image.Image, box: tuple[int, int, int, int]) -> float:
    """Radius of the tile's rounded corner, from how far along the top-left diagonal it starts."""
    left, top, _, _ = box
    d = next(i for i in range(1, 600) if L.getpixel((left + i, top + i)) > TILE_L)
    return d * math.sqrt(2) / (math.sqrt(2) - 1)


def is_ink(p: tuple[int, ...]) -> bool:
    """Orange arcs and brown outline: dark and saturated (the felt and its shaded rim are not)."""
    r, g, b = p[:3]
    return (r * 299 + g * 587 + b * 114) / 1000 < INK_L and r - b > INK_RB


def ink_extent(im: Image.Image) -> tuple[tuple[float, float], float]:
    """Centre of the artwork's bounding box, and the radius of the circle around it."""
    w, h = im.size
    px = im.convert("RGB").load()
    pts = [(x, y) for y in range(0, h, 2) for x in range(0, w, 2) if is_ink(px[x, y])]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    return (cx, cy), max(math.hypot(x - cx, y - cy) for x, y in pts)


def rounded_mask(size: tuple[int, int], radius: float, ss: int = 4) -> Image.Image:
    big = Image.new("L", (size[0] * ss, size[1] * ss), 0)
    ImageDraw.Draw(big).rounded_rectangle((0, 0, big.width - 1, big.height - 1), radius=radius * ss, fill=255)
    return big.resize(size, Image.LANCZOS)


def any_icon(tile: Image.Image, radius: float, size: int) -> Image.Image:
    rgba = tile.convert("RGBA")
    rgba.putalpha(rounded_mask(tile.size, radius))
    return rgba.resize((size, size), Image.LANCZOS)


def full_bleed(tile: Image.Image, radius: float, size: int, safe: float) -> Image.Image:
    """Artwork scaled into a centred circle of radius safe*size over the tile's fill colour."""
    # the tile interior, inside its rim and rounded corners
    inset = int(radius * 0.35)
    interior = tile.crop((inset, inset, tile.width - inset, tile.height - inset))
    (cx, cy), r = ink_extent(interior)
    scale = safe * size / r
    scaled = interior.resize((round(interior.width * scale), round(interior.height * scale)), Image.LANCZOS)
    fill = tile.getpixel((tile.width // 2, int(tile.height * 0.08)))
    canvas = Image.new("RGB", (size, size), fill)
    # blend in through a soft circle just outside the artwork, so no rectangular seam shows
    feather = Image.new("L", scaled.size, 0)
    fx, fy, fr = cx * scale, cy * scale, safe * size * 1.12
    ImageDraw.Draw(feather).ellipse((fx - fr, fy - fr, fx + fr, fy + fr), fill=255)
    feather = feather.filter(ImageFilter.GaussianBlur(size * 0.03))
    canvas.paste(scaled, (round(size / 2 - cx * scale), round(size / 2 - cy * scale)), feather)
    return canvas


def check(out: Path) -> list[str]:
    problems = []
    a = Image.open(out / "icon-512.png").convert("RGBA")
    for xy in [(0, 0), (511, 0), (0, 511), (511, 511)]:
        if a.getpixel(xy)[3] != 0:
            problems.append(f"icon-512.png corner {xy} is not transparent (square frame)")
    if a.getpixel((256, 256))[3] != 255:
        problems.append("icon-512.png centre is not opaque")
    for name, safe in [("icon-512-maskable.png", 0.4), ("apple-touch-icon.png", 0.47)]:
        im = Image.open(out / name)
        if im.mode != "RGB":
            problems.append(f"{name} is {im.mode}, expected opaque RGB")
        rgb = im.convert("RGB")
        px, w = rgb.load(), rgb.width
        far = max(
            (math.hypot(x - w / 2, y - w / 2) for y in range(w) for x in range(w) if is_ink(px[x, y])),
            default=0,
        )
        if far > safe * w or far < 0.3 * w:
            problems.append(f"{name}: artwork reaches {far:.0f}px from centre, want {0.3 * w:.0f}-{safe * w:.0f}px")
    return problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="assets/generated/P128/appIcon.png")
    ap.add_argument("--out", default="web/public/icons")
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    out = Path(args.out)
    if args.check:
        problems = check(out)
        print("\n".join(problems) or "OK")
        return 1 if problems else 0
    src = Image.open(args.src).convert("RGB")
    box = tile_bbox(src.convert("L"))
    radius = corner_radius(src.convert("L"), box)
    tile = src.crop(box)
    print(f"tile {box}, corner radius {radius:.0f}px")
    any_icon(tile, radius, 512).save(out / "icon-512.png", optimize=True)
    any_icon(tile, radius, 192).save(out / "icon-192.png", optimize=True)
    full_bleed(tile, radius, 512, MASKABLE_SAFE).save(out / "icon-512-maskable.png", optimize=True)
    full_bleed(tile, radius, 180, APPLE_SAFE).save(out / "apple-touch-icon.png", optimize=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
