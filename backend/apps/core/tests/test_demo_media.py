import io
from unittest import mock

import pytest
from PIL import Image

from apps.core import demo_media
from apps.core.demo_avatars import DEMO_LOGO_STYLES, render_logo


class _Response(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def _jpeg(size=(600, 400)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, "#336699").save(buf, format="JPEG")
    return buf.getvalue()


def test_fetch_webp_reencodes_to_requested_size():
    photo = demo_media.DEMO_PROFILE_PHOTOS["ana.souza"]
    with mock.patch.object(demo_media.urllib.request, "urlopen", return_value=_Response(_jpeg())) as urlopen:
        data = demo_media.fetch_webp(photo, 480, 480)
    assert urlopen.call_args.args[0].full_url.startswith("https://images.unsplash.com/photo-")
    image = Image.open(io.BytesIO(data))
    assert image.format == "WEBP" and image.size == (480, 480)


def test_fetch_webp_rejects_non_images():
    photo = demo_media.DEMO_POST_PHOTOS["bruno.lima"]
    with mock.patch.object(demo_media.urllib.request, "urlopen", return_value=_Response(b"<html>not an image</html>")):
        with pytest.raises(Exception):
            demo_media.fetch_webp(photo, 1200, 750)


def test_every_demo_company_logo_renders():
    for style in DEMO_LOGO_STYLES.values():
        image = Image.open(io.BytesIO(render_logo(style)))
        assert image.size == (480, 480)
