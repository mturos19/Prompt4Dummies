"""Regenerate icons/icon{16,32,48,128}.png (needs Pillow): python tools/make_icons.py"""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
YELLOW = (255, 212, 0, 255)  # "for dummies" yellow
BLACK = (10, 10, 10, 255)
FG = BLACK


def draw(size: int) -> Image.Image:
    s = size * 4  # supersample for smooth edges
    # Square yellow tile with a hard black edge, Win95-style (no rounding).
    img = Image.new("RGBA", (s, s), BLACK)
    d = ImageDraw.Draw(img)
    edge = max(4, round(s * 0.07))
    d.rectangle([edge, edge, s - 1 - edge, s - 1 - edge], fill=YELLOW)
    cx = cy = s / 2
    h = s * 0.25  # arrow half-height
    bar_w = s * 0.085
    gap = s * 0.06
    depth = s * 0.22
    d.rounded_rectangle([cx - bar_w / 2, cy - h * 1.25, cx + bar_w / 2, cy + h * 1.25], radius=bar_w / 2, fill=FG)
    lt, rt = cx - bar_w / 2 - gap, cx + bar_w / 2 + gap
    d.polygon([(lt, cy), (lt - depth, cy - h), (lt - depth, cy + h)], fill=FG)
    d.polygon([(rt, cy), (rt + depth, cy - h), (rt + depth, cy + h)], fill=FG)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for n in (16, 32, 48, 128):
        draw(n).save(OUT / f"icon{n}.png")
        print("wrote", OUT / f"icon{n}.png")
