"""Build Chrome Web Store assets into store/ (needs Pillow).

    npm run e2e -- --shots store/raw     # fresh screenshots first
    python tools/store_assets.py

Writes store/prompt4dummies-<version>.zip, store/screenshot-{1..5}.png
(1280x800) and store/promo-small.png (440x280).
"""
import json
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from make_icons import draw as draw_icon

ROOT = Path(__file__).resolve().parent.parent
STORE = ROOT / "store"
RAW = STORE / "raw"
# Only what the extension loads; tests, tools and images stay out.
SHIP = ["manifest.json", "background.js", "content", "icons", "lib", "options", "popup", "ui"]

YELLOW = (255, 212, 0)
BLACK = (10, 10, 10)
PAPER = (255, 247, 176)
FONT = "C:/Windows/Fonts/ariblk.ttf"
FONT_TEXT = "C:/Windows/Fonts/arialbd.ttf"


def build_zip() -> Path:
    version = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))["version"]
    out = STORE / f"prompt4dummies-{version}.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name in SHIP:
            p = ROOT / name
            for f in sorted([p] if p.is_file() else p.rglob("*")):
                if f.is_file():
                    z.write(f, f.relative_to(ROOT).as_posix())  # forward slashes, or the store rejects it
    with zipfile.ZipFile(out) as z:
        names = z.namelist()
        assert "manifest.json" in names and all("\\" not in n for n in names), names
    return out


def fit(img: Image.Image, w: int, h: int) -> Image.Image:
    scale = min(w / img.width, h / img.height, 1.0)
    return img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)


def slide(caption: str, imgs: list[Image.Image], bg=PAPER) -> Image.Image:
    W, H, BAND, PAD = 1280, 800, 110, 24
    canvas = Image.new("RGB", (W, H), bg)
    d = ImageDraw.Draw(canvas)
    d.rectangle([0, 0, W, BAND], fill=YELLOW)
    d.rectangle([0, BAND, W, BAND + 6], fill=BLACK)
    font = ImageFont.truetype(FONT, 40)
    d.text((W / 2, BAND / 2), caption, font=font, fill=BLACK, anchor="mm")
    area_w = (W - PAD * (len(imgs) + 1)) // len(imgs)
    area_h = H - BAND - 6 - PAD * 2
    fitted = [fit(i.convert("RGB"), area_w, area_h) for i in imgs]
    total = sum(f.width for f in fitted) + PAD * (len(fitted) - 1)
    x = (W - total) // 2
    for f in fitted:
        y = BAND + 6 + PAD + (area_h - f.height) // 2
        d.rectangle([x + 8, y + 8, x + f.width + 8, y + f.height + 8], fill=BLACK)  # hard Win95 shadow
        canvas.paste(f, (x, y))
        x += f.width + PAD
    return canvas


def promo() -> Image.Image:
    img = Image.new("RGB", (440, 280), YELLOW)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 439, 279], outline=BLACK, width=8)
    icon = Image.open(ROOT / "icons" / "icon128.png").convert("RGBA").resize((96, 96), Image.LANCZOS)
    img.paste(icon, (40, 60), icon)
    d.text((152, 78), "Prompt", font=ImageFont.truetype(FONT, 34), fill=BLACK)
    tag = ImageFont.truetype(FONT, 28)
    box = d.textbbox((160, 122), "4Dummies", font=tag)
    d.rectangle([box[0] - 8, box[1] - 6, box[2] + 8, box[3] + 6], fill=BLACK)
    d.text((160, 122), "4Dummies", font=tag, fill=YELLOW)
    body = ImageFont.truetype(FONT_TEXT, 22)
    d.text((40, 190), "Same answer. Fewer tokens.", font=body, fill=BLACK)
    d.text((40, 222), "Squeeze the fluff out of your prompts.", font=ImageFont.truetype(FONT_TEXT, 17), fill=BLACK)
    return img


def main() -> None:
    raw = lambda n: Image.open(RAW / f"{n}.png")
    popup = raw("popup").crop((0, 0, 420, 595))
    history = raw("popup-history").crop((0, 0, 420, 335))
    options = raw("options").crop((120, 25, 835, 775))
    slides = [
        slide("See exactly what gets cut", [raw("claude.ai-2-panel")]),
        slide("One click: same ask, 73% fewer tokens", [raw("chatgpt.com-3-replaced")]),
        slide("Works on ChatGPT, Claude, Gemini & more", [raw("chatgpt.com-2-panel")]),
        slide("Squeeze anything from the toolbar", [popup, history]),
        slide("Pick how hard to squeeze", [options]),
    ]
    for i, s in enumerate(slides, 1):
        s.save(STORE / f"screenshot-{i}.png")
    promo().save(STORE / "promo-small.png")
    # Store icon: 96x96 artwork centred on a transparent 128x128, per the store's image guidelines.
    icon = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    icon.paste(draw_icon(96), (16, 16))
    icon.save(STORE / "store-icon.png")
    print(build_zip())


if __name__ == "__main__":
    main()
