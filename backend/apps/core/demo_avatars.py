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


def _diagonal_gradient(size: int, top: str, bottom: str) -> Image.Image:
    a, b = _hex(top), _hex(bottom)
    small = Image.new("RGB", (64, 64))
    px = small.load()
    for y in range(64):
        for x in range(64):
            t = (x * 0.35 + y * 0.65) / 63
            px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))
    return small.resize((size, size), Image.BICUBIC)


def _with_shadow(base: Image.Image, layer: Image.Image, u: float, offset: int = 10, blur: int = 14, opacity: int = 70) -> None:
    """Composite ``layer`` (RGBA) over ``base`` with a soft drop shadow."""
    alpha = layer.split()[3]
    shadow = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    shadow.putalpha(alpha.point(lambda v: v * opacity // 255))
    shadow = shadow.filter(ImageFilter.GaussianBlur(blur * u))
    base.alpha_composite(shadow, (0, int(offset * u)))
    base.alpha_composite(layer)


def render_logo(style: LogoStyle) -> bytes:
    """Illustrated company mark on a rounded gradient tile, with depth (480 × 480 WebP)."""
    s = SIZE * SCALE
    u = s / 480

    def box(x0, y0, x1, y1):
        return [x0 * u, y0 * u, x1 * u, y1 * u]

    def pts(*xy):
        return [(x * u, y * u) for x, y in xy]

    tile = _diagonal_gradient(s, style.bg_top, style.bg_bottom).convert("RGBA")
    # soft light in the top-left corner and a subtle ring for depth
    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse(box(-160, -200, 300, 240), fill=(255, 255, 255, 70))
    tile.alpha_composite(glow.filter(ImageFilter.GaussianBlur(60 * u)))
    ring = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    ImageDraw.Draw(ring).ellipse(box(250, 250, 640, 640), outline=(255, 255, 255, 34), width=int(26 * u))
    tile.alpha_composite(ring)

    mark = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(mark)
    fg = style.fg
    soft = (*_hex(style.fg), 150)
    dark = style.bg_bottom

    if style.mark == "cloud":
        # back cloud (translucent) + front cloud + upload arrow
        for x0, y0, x1, y1 in [(220, 120, 340, 240), (290, 160, 390, 260)]:
            d.ellipse(box(x0, y0, x1, y1), fill=soft)
        d.rounded_rectangle(box(230, 200, 395, 262), radius=31 * u, fill=soft)
        for x0, y0, x1, y1 in [(88, 210, 228, 350), (158, 146, 318, 306), (262, 206, 386, 330)]:
            d.ellipse(box(x0, y0, x1, y1), fill=fg)
        d.rounded_rectangle(box(100, 268, 380, 350), radius=41 * u, fill=fg)
        d.polygon(pts((238, 200), (196, 252), (280, 252)), fill=dark)
        d.rounded_rectangle(box(225, 240, 251, 318), radius=10 * u, fill=dark)
    elif style.mark == "chart":
        heights = [96, 150, 124, 214]
        for i, h in enumerate(heights):
            x = 104 + i * 72
            d.rounded_rectangle(box(x, 372 - h, x + 52, 372), radius=16 * u, fill=fg if i == 3 else soft)
        d.line(pts((112, 250), (186, 190), (256, 222), (360, 120)), fill=style.accent, width=int(18 * u), joint="curve")
        for x, y in [(112, 250), (186, 190), (256, 222)]:
            d.ellipse(box(x - 14, y - 14, x + 14, y + 14), fill=style.accent)
        d.polygon(pts((388, 92), (330, 104), (376, 150)), fill=style.accent)  # arrow head
    elif style.mark == "pixel":
        heart = ["0110110", "1111111", "1111111", "0111110", "0011100", "0001000"]
        for r, row in enumerate(heart):
            for c, on in enumerate(row):
                if on == "1":
                    x, y = 80 + c * 46, 104 + r * 46
                    colour = style.accent if (r, c) in ((1, 1), (1, 2), (2, 1)) else (fg if c >= 3 or r >= 3 else soft)
                    d.rounded_rectangle(box(x, y, x + 41, y + 41), radius=10 * u, fill=colour)
        d.rounded_rectangle(box(356, 72, 384, 100), radius=7 * u, fill=fg)  # sparkle pixel
        d.rounded_rectangle(box(392, 112, 410, 130), radius=5 * u, fill=soft)
    elif style.mark == "route":
        route = [(118, 352), (176, 318), (232, 336), (290, 296), (318, 246)]
        for i in range(len(route) - 1):  # dashed route
            (x0, y0), (x1, y1) = route[i], route[i + 1]
            for t0 in (0.0, 0.5):
                t1 = t0 + 0.32
                d.line(pts((x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0), (x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1)), fill=fg, width=int(16 * u))
        d.ellipse(box(94, 328, 142, 376), fill=fg)
        d.ellipse(box(108, 342, 128, 362), fill=dark)
        # destination pin
        d.ellipse(box(262, 84, 392, 214), fill=style.accent)
        d.polygon(pts((274, 172), (380, 172), (327, 262)), fill=style.accent)
        d.ellipse(box(300, 122, 354, 176), fill=dark)

    base = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    base.alpha_composite(tile)
    _with_shadow(base, mark, u)
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s - 1, s - 1], radius=104 * u, fill=255)
    out = Image.new("RGB", (s, s), "#ffffff")
    out.paste(base.convert("RGB"), (0, 0), mask)
    out = out.resize((SIZE, SIZE), Image.LANCZOS)
    buf = io.BytesIO()
    out.save(buf, format="WEBP", quality=92)
    return buf.getvalue()


# One mark per demo company (keyed by the company e-mail's local part + domain label).
DEMO_LOGO_STYLES: dict[str, LogoStyle] = {
    "nuvemazul": LogoStyle("#5b8cff", "#0a3fb8", "cloud"),
    "dataviva": LogoStyle("#3ccf9a", "#0b6b45", "chart", accent="#ffe08a"),
    "pixel": LogoStyle("#ffb35c", "#e0457b", "pixel", accent="#ffd3e2"),
    "rotacerta": LogoStyle("#ff7a6b", "#a3162c", "route", accent="#ffd28a"),
}
