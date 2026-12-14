# Generates the Android and iOS launcher icons and splash screens from the OmniPlay logo
# (white drop mark on navy, designer's files in Desktop\Klasörler\Gorseller\OmniPlay-Logo).
# Run: python tools/make_icons.py
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android" / "app" / "src" / "main" / "res"
LOGO = Path.home() / "Desktop" / "Klasörler" / "Gorseller" / "OmniPlay-Logo"
MARK = Image.open(LOGO / "omniplay-isaret-beyaz.png").convert("RGBA")
WALL = Image.open(LOGO / "omniplay-wallpaper-koyu.png").convert("RGB")
WORD = Image.open(LOGO / "omniplay-yazi-beyaz.png").convert("RGBA")
MARK_BOX, WORD_BOX = (655, 629, 996, 1032), (574, 1111, 1037, 1176)  # where the logo sits in the 1600px wallpaper
TOP, BOTTOM = (14, 30, 120), (8, 14, 70)


def gradient(size):
    img = Image.new("RGB", (size, size))
    for y in range(size):
        t = y / max(1, size - 1)
        img.paste(tuple(int(a + (b - a) * t) for a, b in zip(TOP, BOTTOM)), (0, y, size, y + 1))
    return img.convert("RGBA")


def mark(size, ratio):
    """White mark with a soft blue glow, centred on a transparent square; `ratio` = mark height / size."""
    s = ratio * size / max(MARK.size)
    m = MARK.resize((max(1, int(MARK.width * s)), max(1, int(MARK.height * s))), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    pos = ((size - m.width) // 2, (size - m.height) // 2)
    glow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    glow.paste((120, 150, 255, 255), pos, m)
    out.alpha_composite(glow.filter(ImageFilter.GaussianBlur(max(1, size / 40))))
    out.alpha_composite(m, pos)
    return out


def tile(size, rounded=True):
    img = gradient(size)
    img.alpha_composite(mark(size, 0.58))
    if rounded:
        mask = Image.new("L", (size * 4, size * 4), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size * 4, size * 4], radius=size, fill=255)
        img.putalpha(mask.resize((size, size), Image.LANCZOS))
    return img


def save(img, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)


DENSITY = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
for name, k in DENSITY.items():
    legacy = round(48 * k)
    save(tile(legacy), RES / f"mipmap-{name}" / "ic_launcher.png")
    round_icon = tile(legacy, rounded=False)
    mask = Image.new("L", (legacy * 4, legacy * 4), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, legacy * 4, legacy * 4], fill=255)
    round_icon.putalpha(mask.resize((legacy, legacy), Image.LANCZOS))
    save(round_icon, RES / f"mipmap-{name}" / "ic_launcher_round.png")
    # Adaptive icon foreground: 108dp canvas, artwork inside the 66dp safe zone.
    save(mark(round(108 * k), 0.4), RES / f"mipmap-{name}" / "ic_launcher_foreground.png")

(RES / "values" / "ic_launcher_background.xml").write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0B1660</color>\n</resources>\n',
    encoding="utf-8")

# Splash screens: the dark wavy wallpaper, cropped to fill, with the mark in the middle.
for folder in RES.glob("drawable*"):
    splash = folder / "splash.png"
    if not splash.exists():
        continue
    w, h = Image.open(splash).size
    k = max(w / WALL.width, h / WALL.height)
    bg = WALL.resize((int(WALL.width * k) + 1, int(WALL.height * k) + 1), Image.LANCZOS)
    left, top = (bg.width - w) // 2, (bg.height - h) // 2
    bg = bg.crop((left, top, left + w, top + h)).convert("RGBA")
    bg.alpha_composite(Image.new("RGBA", (w, h), (4, 6, 26, 110)))
    # The wallpaper already carries the logo; lay the white logo exactly over it.
    for img, (x0, y0, x1, y1) in ((MARK, MARK_BOX), (WORD, WORD_BOX)):
        sized = img.resize((round((x1 - x0) * k), round((y1 - y0) * k)), Image.LANCZOS)
        bg.alpha_composite(sized, (round(x0 * k) - left, round(y0 * k) - top))
    bg.convert("RGB").save(splash)

# iOS: one 1024 px app icon (no transparency allowed) and the 2732 px square splash, three copies.
IOS = ROOT / "ios" / "App" / "App" / "Assets.xcassets"
if IOS.exists():
    tile(1024, rounded=False).convert("RGB").save(IOS / "AppIcon.appiconset" / "AppIcon-512@2x.png")
    n = 2732
    k = n / min(WALL.size)
    bg = WALL.resize((int(WALL.width * k), int(WALL.height * k)), Image.LANCZOS).convert("RGBA")
    bg.alpha_composite(Image.new("RGBA", bg.size, (4, 6, 26, 110)))
    for img, (x0, y0, x1, y1) in ((MARK, MARK_BOX), (WORD, WORD_BOX)):
        sized = img.resize((round((x1 - x0) * k), round((y1 - y0) * k)), Image.LANCZOS)
        bg.alpha_composite(sized, (round(x0 * k), round(y0 * k)))
    for name in ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"):
        bg.convert("RGB").save(IOS / "Splash.imageset" / name)
print("icons and splash screens written")
