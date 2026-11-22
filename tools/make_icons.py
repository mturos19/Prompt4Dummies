"""Regenerate icons/icon{16,32,48,128}.png (needs Pillow): python tools/make_icons.py"""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
TOP_LEFT = (124, 92, 255)  # violet
BOTTOM_RIGHT = (61, 123, 255)  # blue
FG = (255, 255, 255, 255)


def gradient(s: int) -> Image.Image:
    g = Image.new("RGBA", (s, s))
    px = g.load()
    for y in range(s):
        for x in range(s):
            t = (x + y) / (2 * (s - 1))
            px[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(TOP_LEFT, BOTTOM_RIGHT)) + (255,)
    return g


def draw(size: int) -> Image.Image:
    s = size * 4  # supersample for smooth edges
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.24), fill=255)
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    img.paste(gradient(s), (0, 0), mask)

    d = ImageDraw.Draw(img)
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
