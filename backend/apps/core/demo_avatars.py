"""Illustrated profile pictures for the fictional demo candidates.

Deliberately stylised (flat bust silhouette, no facial features) so they can never be
mistaken for photos of real people. Rendered at 4× and downscaled for smooth edges.
"""
from __future__ import annotations

import io
from dataclasses import dataclass

from PIL import Image, ImageDraw, ImageFilter

SIZE = 480
SCALE = 4


@dataclass(frozen=True)
class AvatarStyle:
    bg_top: str
    bg_bottom: str
    shirt: str
    hair: str
    hair_style: str  # "short" | "long" | "bun" | "curly" | "wavy" | "buzz"
    skin: str = "#f4dccb"


def _hex(color: str) -> tuple[int, int, int]:
    color = color.lstrip("#")
    return tuple(int(color[i:i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def _gradient(size: int, top: str, bottom: str) -> Image.Image:
    a, b = _hex(top), _hex(bottom)
    img = Image.new("RGB", (size, size))
    draw = ImageDraw.Draw(img)
    for y in range(size):
        t = y / (size - 1)
        draw.line([(0, y), (size, y)], fill=tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)))
    return img


def render_avatar(style: AvatarStyle) -> bytes:
    s = SIZE * SCALE
    img = _gradient(s, style.bg_top, style.bg_bottom)
    d = ImageDraw.Draw(img)
    u = s / 480  # design units are in a 480 × 480 grid

    def box(x0, y0, x1, y1):
        return [x0 * u, y0 * u, x1 * u, y1 * u]

    cx, head_top, head_bottom = 240, 120, 290
    # Hair behind the head/shoulders (long styles).
    if style.hair_style == "long":
        d.rounded_rectangle(box(138, 150, 342, 360), radius=90 * u, fill=style.hair)
    if style.hair_style == "wavy":
        d.rounded_rectangle(box(146, 150, 334, 330), radius=80 * u, fill=style.hair)
    # Shoulders / shirt.
    d.ellipse(box(70, 330, 410, 640), fill=style.shirt)
    # Neck.
    d.rounded_rectangle(box(208, 255, 272, 345), radius=26 * u, fill=style.skin)
    d.ellipse(box(196, 300, 284, 360), fill=style.shirt)  # collar curve
    d.rounded_rectangle(box(214, 255, 266, 322), radius=24 * u, fill=style.skin)
    # Head base, then hair, then the face drawn over the hair so the hairline is curved.
    d.ellipse(box(cx - 78, head_top, cx + 78, head_bottom), fill=style.skin)
    hs = style.hair_style
    face_top = {"short": 52, "long": 58, "wavy": 58, "bun": 54, "buzz": 30, "curly": 46}[hs]
    if hs in ("short", "long", "wavy", "bun"):
        d.ellipse(box(cx - 86, head_top - 16, cx + 86, head_top + 168), fill=style.hair)
        if hs == "bun":
            d.ellipse(box(cx - 40, head_top - 64, cx + 40, head_top + 14), fill=style.hair)
        if hs == "short":  # side part
            d.pieslice(box(cx - 96, head_top - 20, cx + 40, head_top + 120), 160, 280, fill=style.hair)
    elif hs == "buzz":
        d.ellipse(box(cx - 80, head_top - 6, cx + 80, head_top + 150), fill=style.hair)
    elif hs == "curly":
        for dx, dy, r in [(-62, 22, 38), (-30, -4, 42), (8, -12, 44), (46, -2, 40), (72, 26, 32), (-78, 58, 26), (80, 62, 24)]:
            d.ellipse(box(cx + dx - r, head_top + dy - r, cx + dx + r, head_top + dy + r), fill=style.hair)
    d.ellipse(box(cx - 72, head_top + face_top, cx + 72, head_bottom), fill=style.skin)
    # Ear hints for depth.
    d.ellipse(box(cx - 88, 196, cx - 66, 236), fill=style.skin)
    d.ellipse(box(cx + 66, 196, cx + 88, 236), fill=style.skin)

    img = img.filter(ImageFilter.SMOOTH).resize((SIZE, SIZE), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=90)
    return buf.getvalue()


# One style per demo candidate (brand blues plus complementary accents).
DEMO_AVATAR_STYLES: dict[str, AvatarStyle] = {
    "ana.souza": AvatarStyle("#6f9cff", "#0052dc", "#0a2f86", "#3b2417", "long"),
    "bruno.lima": AvatarStyle("#7fd1b9", "#0f8a4f", "#0b4f33", "#1f1a17", "short", skin="#d9a982"),
    "carla.mendes": AvatarStyle("#ffd28a", "#e08a00", "#7a3e00", "#5a2d14", "bun", skin="#e8bf9f"),
    "diego.santos": AvatarStyle("#9fb4ff", "#3e4b70", "#1d2540", "#120d0b", "curly", skin="#8d5a3b"),
    "elisa.rocha": AvatarStyle("#f2a7c4", "#c2477a", "#6e1f42", "#b5651d", "wavy"),
    "felipe.araujo": AvatarStyle("#a9c7d8", "#2b6a8c", "#173b4f", "#3a3a3a", "buzz", skin="#f0cfb5"),
}


# -- company logos ---------------------------------------------------------------------------------
@dataclass(frozen=True)
class LogoStyle:
    bg_top: str
    bg_bottom: str
    mark: str  # "cloud" | "chart" | "pixel" | "route"
    fg: str = "#ffffff"
    accent: str = "#ffd28a"


def render_logo(style: LogoStyle) -> bytes:
    """Flat illustrated company mark on a rounded gradient tile (480 × 480 WebP)."""
    s = SIZE * SCALE
    u = s / 480
    tile = _gradient(s, style.bg_top, style.bg_bottom)
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=96 * u, fill=255)
    img = Image.new("RGB", (s, s), "#ffffff")
    img.paste(tile, (0, 0), mask)
    d = ImageDraw.Draw(img)

    def box(x0, y0, x1, y1):
        return [x0 * u, y0 * u, x1 * u, y1 * u]

    if style.mark == "cloud":
        for x0, y0, x1, y1 in [(96, 210, 236, 350), (170, 140, 330, 300), (270, 200, 390, 320)]:
            d.ellipse(box(x0, y0, x1, y1), fill=style.fg)
        d.rounded_rectangle(box(110, 270, 380, 350), radius=40 * u, fill=style.fg)
        # small "upload" arrow in the brand colour
        d.polygon([(240 * u, 205 * u), (205 * u, 250 * u), (275 * u, 250 * u)], fill=style.bg_bottom)
        d.rounded_rectangle(box(229, 240, 251, 305), radius=8 * u, fill=style.bg_bottom)
    elif style.mark == "chart":
        for i, h in enumerate([90, 150, 120, 210]):
            x = 112 + i * 68
            d.rounded_rectangle(box(x, 360 - h, x + 50, 360), radius=14 * u, fill=style.fg)
        d.line([(120 * u, 230 * u), (200 * u, 175 * u), (265 * u, 205 * u), (370 * u, 115 * u)], fill=style.accent, width=int(16 * u), joint="curve")
        d.ellipse(box(354, 99, 386, 131), fill=style.accent)
    elif style.mark == "pixel":
        heart = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"]
        for r, row in enumerate(heart):
            for c, on in enumerate(row):
                if on == "1":
                    x, y = 82 + c * 46, 100 + r * 46
                    colour = style.accent if (r, c) in ((1, 1), (1, 2), (2, 1)) else style.fg
                    d.rounded_rectangle(box(x, y, x + 40, y + 40), radius=9 * u, fill=colour)
    elif style.mark == "route":
        pts = [(130, 340), (200, 300), (260, 330), (330, 250), (350, 170)]
        d.line([(x * u, y * u) for x, y in pts], fill=style.fg, width=int(18 * u), joint="curve")
        for x, y, r in [(130, 340, 26), (260, 330, 18)]:
            d.ellipse(box(x - r, y - r, x + r, y + r), fill=style.fg)
        # destination pin
        d.ellipse(box(300, 92, 400, 192), fill=style.accent)
        d.polygon([(312 * u, 165 * u), (388 * u, 165 * u), (350 * u, 235 * u)], fill=style.accent)
        d.ellipse(box(330, 122, 370, 162), fill=style.bg_bottom)

    img = img.filter(ImageFilter.SMOOTH).resize((SIZE, SIZE), Image.LANCZOS)
    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=90)
    return buf.getvalue()


# One mark per demo company (keyed by the company e-mail's local part + domain label).
DEMO_LOGO_STYLES: dict[str, LogoStyle] = {
    "nuvemazul": LogoStyle("#6f9cff", "#0052dc", "cloud"),
    "dataviva": LogoStyle("#4fc08d", "#0f8a4f", "chart", accent="#ffe08a"),
    "pixel": LogoStyle("#ffb26b", "#d9480f", "pixel", accent="#071a42"),
    "rotacerta": LogoStyle("#ff8a8a", "#c62828", "route", accent="#ffd28a"),
}
