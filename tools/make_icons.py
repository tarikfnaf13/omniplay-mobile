# Generates the Android launcher icons and splash screens from the OmniPlay mark
# (blue tile, light ring, green play triangle — same as src/logo.svg).
# Run: python tools/make_icons.py   (re-run after swapping in the final logo design)
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android" / "app" / "src" / "main" / "res"
BLUE, LIGHT, GREEN, BG = (49, 89, 201), (225, 230, 245), (120, 230, 150), (10, 13, 31)
SS = 4  # supersampling for smooth edges


def mark(size, tile=True, scale=1.0):
    """The logo on a transparent square; `scale` shrinks it inside the canvas."""
    n = size * SS
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    s = n * scale
    o = (n - s) / 2
    if tile:
        d.rounded_rectangle([o, o, o + s, o + s], radius=s * 0.25, fill=BLUE)
    c, r, w = n / 2, s * 0.28, s * 0.08
    d.ellipse([c - r, c - r, c + r, c + r], outline=LIGHT, width=round(w))
    t = s * 0.14
    d.polygon([(c - t * 0.75, c - t), (c + t * 1.1, c), (c - t * 0.75, c + t)], fill=GREEN)
    return img.resize((size, size), Image.LANCZOS)


def save(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)


DENSITY = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for name, k in DENSITY.items():
    legacy = round(48 * k)
    save(mark(legacy), RES / f"mipmap-{name}" / "ic_launcher.png")
    round_icon = mark(legacy)
    mask = Image.new("L", (legacy * SS, legacy * SS), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, legacy * SS, legacy * SS], fill=255)
    round_icon.putalpha(mask.resize((legacy, legacy), Image.LANCZOS))
    save(round_icon, RES / f"mipmap-{name}" / "ic_launcher_round.png")
    # Adaptive icon foreground: 108dp canvas, artwork inside the 66dp safe zone, no tile.
    save(mark(round(108 * k), tile=False, scale=0.95), RES / f"mipmap-{name}" / "ic_launcher_foreground.png")

(RES / "values" / "ic_launcher_background.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#3159C9</color>\n</resources>\n',
    encoding="utf-8")

# Splash screens: dark background with the logo in the middle.
for folder in RES.glob("drawable*"):
    splash = folder / "splash.png"
    if not splash.exists():
        continue
    w, h = Image.open(splash).size
    img = Image.new("RGB", (w, h), BG)
    m = mark(round(min(w, h) * 0.28))
    img.paste(m, ((w - m.width) // 2, (h - m.height) // 2), m)
    img.save(splash)
print("icons and splash screens written")
