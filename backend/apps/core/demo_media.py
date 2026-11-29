"""Free stock photos (Unsplash License) used by ``setup_demo_accounts``.

The Unsplash License allows free use, including commercial use, without attribution;
credits are still listed in ``docs/CREDITOS_IMAGENS.md``. The people in these photos are
models in stock photography: the demo accounts that use them are fictional, and each is
flagged ``is_demo``.

Photos are downloaded from images.unsplash.com when the command runs, re-encoded as WebP
(no metadata kept) and uploaded to the public Supabase Storage bucket. If a download
fails, the command falls back to the illustrated images in ``demo_avatars``.
"""
from __future__ import annotations

import io
import urllib.request
from dataclasses import dataclass

from PIL import Image

UNSPLASH_CDN = "https://images.unsplash.com/photo-{id}?w={w}&h={h}&fit=crop&crop={crop}&q=85&fm=jpg"


@dataclass(frozen=True)
class StockPhoto:
    cdn_id: str      # the "photo-…" id on images.unsplash.com
    page: str        # photo page on unsplash.com
    author: str      # photographer's Unsplash handle


# Profile photos for the fictional candidates (keyed by e-mail local part).
DEMO_PROFILE_PHOTOS: dict[str, StockPhoto] = {
    "ana.souza": StockPhoto("1589729132389-8f0e0b55b91e", "https://unsplash.com/photos/4BG2yKyCaWg", "fresh_studio"),
    "bruno.lima": StockPhoto("1500648767791-00dcc994a43e", "https://unsplash.com/photos/7YVZYZeITc8", "juricakoletic"),
    "carla.mendes": StockPhoto("1701728667207-54b43dbdab97", "https://unsplash.com/photos/QuDxxWypu9U", "amirreza_momennia"),
    "diego.santos": StockPhoto("1588178454780-441fa5b99fa5", "https://unsplash.com/photos/0OczC2-oFsA", "tekimax"),
    "elisa.rocha": StockPhoto("1494790108377-be9c29b29330", "https://unsplash.com/photos/mEZ3PoFGs_k", "michaeldam"),
    "felipe.araujo": StockPhoto("1507003211169-0a1dd7228f2d", "https://unsplash.com/photos/iFgRcqHznqg", "miracletwentyone"),
}

# Pictures attached to demo posts (keyed by the post author's e-mail local part + domain label).
DEMO_POST_PHOTOS: dict[str, StockPhoto] = {
    "ana.souza": StockPhoto("1574887427561-d3d5d58c9273", "https://unsplash.com/photos/4MoIpDcSlr4", "sigmund"),
    "bruno.lima": StockPhoto("1515879218367-8466d910aaa4", "https://unsplash.com/photos/ieic5Tq8YMk", "cdr6934"),
    "carla.mendes": StockPhoto("1608222351212-18fe0ec7b13b", "https://unsplash.com/photos/tR0jvlsmCuQ", "pathdigital"),
    "rh@nuvemazul": StockPhoto("1572021335469-31706a17aaef", "https://unsplash.com/photos/Of_m3hMsoAA", "judmackrill"),
    "diego.santos": StockPhoto("1541178735493-479c1a27ed24", "https://unsplash.com/photos/7d4LREDSPyQ", "disruptxn"),
    "elisa.rocha": StockPhoto("1576595580361-90a855b84b20", "https://unsplash.com/photos/wusOJ-2uY6w", "amayli"),
    "talentos@dataviva": StockPhoto("1603201667230-bd139210db18", "https://unsplash.com/photos/UpsEF48wAgk", "cherrydeck"),
}

MAX_DOWNLOAD_BYTES = 8 * 1024 * 1024


def fetch_webp(photo: StockPhoto, width: int, height: int, crop: str = "entropy") -> bytes:
    """Download a cropped rendition from the Unsplash CDN and return it re-encoded as WebP."""
    url = UNSPLASH_CDN.format(id=photo.cdn_id, w=width, h=height, crop=crop)
    request = urllib.request.Request(url, headers={"User-Agent": "Appliety-demo-setup"})
    with urllib.request.urlopen(request, timeout=30) as response:  # noqa: S310 - fixed https host
        data = response.read(MAX_DOWNLOAD_BYTES + 1)
    if len(data) > MAX_DOWNLOAD_BYTES:
        raise ValueError("imagem grande demais")
    image = Image.open(io.BytesIO(data))
    image.verify()  # reject anything that is not a valid image
    image = Image.open(io.BytesIO(data)).convert("RGB")
    if image.size != (width, height):
        image = image.resize((width, height), Image.LANCZOS)
    buf = io.BytesIO()
    image.save(buf, format="WEBP", quality=84, method=6)
    return buf.getvalue()
