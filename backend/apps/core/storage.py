"""Supabase Storage access. Only Django talks to Storage, using the secret key.

Public bucket  -> profile pictures, logos, covers, post images (public URLs).
Private bucket -> CVs and verification documents (short-lived signed URLs only).
"""
from __future__ import annotations

import io
import logging
import uuid
from dataclasses import dataclass
from urllib.parse import quote

import requests
from django.conf import settings
from django.core.files.uploadedfile import UploadedFile
from PIL import Image, ImageOps, UnidentifiedImageError

from .exceptions import ServiceError

logger = logging.getLogger("appliety")

IMAGE_PRESETS = {
    # kind: (max width, max height, crop to square)
    "avatar": (480, 480, True),
    "logo": (480, 480, True),
    "cover": (1600, 500, False),
    "post": (1600, 1600, False),
}
DOCUMENT_TYPES = {"application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png"}


class StorageError(ServiceError):
    def __init__(self, message="Não foi possível acessar o armazenamento de arquivos."):
        super().__init__(message, code="storage_error", http_status=502)


@dataclass
class StoredFile:
    bucket: str
    path: str
    content_type: str
    size: int


class SupabaseStorage:
    def __init__(self):
        self.base = f"{settings.SUPABASE_URL}/storage/v1"
        self.headers = {
            "Authorization": f"Bearer {settings.SUPABASE_SECRET_KEY}",
            "apikey": settings.SUPABASE_SECRET_KEY,
        }

    def _request(self, method: str, url: str, **kwargs) -> requests.Response:
        try:
            response = requests.request(method, url, headers={**self.headers, **kwargs.pop("headers", {})}, timeout=30, **kwargs)
        except requests.RequestException as exc:
            logger.warning("Supabase Storage indisponível: %s", type(exc).__name__)
            raise StorageError() from exc
        return response

    # -- buckets -------------------------------------------------------------
    def list_buckets(self) -> list[dict]:
        r = self._request("GET", f"{self.base}/bucket")
        if not r.ok:
            raise StorageError(f"Falha ao listar buckets (HTTP {r.status_code}).")
        return r.json()

    def ensure_bucket(self, name: str, public: bool, size_limit: int, mime_types: list[str]) -> str:
        existing = {b["name"]: b for b in self.list_buckets()}
        body = {"id": name, "name": name, "public": public, "file_size_limit": size_limit, "allowed_mime_types": mime_types}
        if name in existing:
            r = self._request("PUT", f"{self.base}/bucket/{name}", json=body)
            action = "atualizado"
        else:
            r = self._request("POST", f"{self.base}/bucket", json=body)
            action = "criado"
        if not r.ok:
            raise StorageError(f"Falha ao configurar o bucket {name} (HTTP {r.status_code}): {r.text[:200]}")
        return action

    # -- objects -------------------------------------------------------------
    def upload(self, bucket: str, path: str, data: bytes, content_type: str) -> None:
        r = self._request(
            "POST", f"{self.base}/object/{bucket}/{quote(path)}", data=data,
            headers={"Content-Type": content_type, "x-upsert": "true", "cache-control": "3600"},
        )
        if not r.ok:
            logger.warning("Upload falhou (HTTP %s)", r.status_code)
            raise StorageError()

    def delete(self, bucket: str, path: str) -> None:
        if not path:
            return
        r = self._request("DELETE", f"{self.base}/object/{bucket}", json={"prefixes": [path]})
        if not r.ok:
            logger.warning("Remoção de arquivo falhou (HTTP %s)", r.status_code)

    def download(self, bucket: str, path: str) -> bytes:
        r = self._request("GET", f"{self.base}/object/{bucket}/{quote(path)}")
        if not r.ok:
            raise StorageError("Arquivo não encontrado.")
        return r.content

    def public_url(self, path: str) -> str:
        return f"{self.base}/object/public/{settings.SUPABASE_BUCKET_PUBLIC}/{quote(path)}"

    def signed_url(self, path: str, expires: int | None = None) -> str:
        expires = expires or settings.SUPABASE_SIGNED_URL_EXPIRES
        r = self._request(
            "POST", f"{self.base}/object/sign/{settings.SUPABASE_BUCKET_PRIVATE}/{quote(path)}",
            json={"expiresIn": expires},
        )
        if not r.ok:
            raise StorageError("Não foi possível gerar o link temporário do arquivo.")
        return f"{self.base}{r.json()['signedURL']}"


class MemoryStorage(SupabaseStorage):
    """In-memory replacement used by the unit tests (no network)."""

    objects: dict[tuple[str, str], bytes] = {}

    def __init__(self):
        self.base = "https://storage.test/storage/v1"

    def list_buckets(self):
        return []

    def ensure_bucket(self, *args, **kwargs):
        return "ignorado"

    def upload(self, bucket, path, data, content_type):
        self.objects[(bucket, path)] = data

    def delete(self, bucket, path):
        self.objects.pop((bucket, path), None)

    def download(self, bucket, path):
        if (bucket, path) not in self.objects:
            raise StorageError("Arquivo não encontrado.")
        return self.objects[(bucket, path)]

    def signed_url(self, path, expires=None):
        return f"{self.base}/object/sign/private/{path}?token=test"


def get_storage() -> SupabaseStorage:
    if getattr(settings, "STORAGE_BACKEND", "supabase") == "memory":
        return MemoryStorage()
    return SupabaseStorage()


# -- validation + processing -------------------------------------------------
def process_image(upload: UploadedFile, kind: str) -> tuple[bytes, str]:
    """Validate an uploaded image, strip metadata, resize, and re-encode as WebP."""
    if upload.size > settings.UPLOAD_MAX_IMAGE_BYTES:
        raise ServiceError(f"A imagem deve ter no máximo {settings.UPLOAD_MAX_IMAGE_BYTES // (1024 * 1024)} MB.")
    try:
        image = Image.open(upload)
        image.verify()
        upload.seek(0)
        image = Image.open(upload)
        if image.format not in {"JPEG", "PNG", "WEBP", "GIF"}:
            raise ServiceError("Formato de imagem não suportado. Use JPG, PNG ou WebP.")
        image = ImageOps.exif_transpose(image)
    except (UnidentifiedImageError, OSError, SyntaxError) as exc:
        raise ServiceError("O arquivo enviado não é uma imagem válida.") from exc
    max_w, max_h, square = IMAGE_PRESETS[kind]
    image = image.convert("RGBA") if image.mode in ("P", "LA", "RGBA") else image.convert("RGB")
    if square:
        image = ImageOps.fit(image, (max_w, max_h), Image.LANCZOS)
    else:
        image.thumbnail((max_w, max_h), Image.LANCZOS)
    buffer = io.BytesIO()
    image.save(buffer, format="WEBP", quality=85, method=4)
    return buffer.getvalue(), "image/webp"


def validate_document(upload: UploadedFile) -> tuple[bytes, str, str]:
    """Allow PDF (and JPG/PNG scans). Checks the real file signature, not the name."""
    if upload.size > settings.UPLOAD_MAX_DOCUMENT_BYTES:
        raise ServiceError(f"O documento deve ter no máximo {settings.UPLOAD_MAX_DOCUMENT_BYTES // (1024 * 1024)} MB.")
    data = upload.read()
    if data.startswith(b"%PDF-"):
        return data, "application/pdf", "pdf"
    if data.startswith(b"\xff\xd8\xff"):
        return data, "image/jpeg", "jpg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return data, "image/png", "png"
    raise ServiceError("Envie um arquivo PDF, JPG ou PNG válido.")


def store_public_image(upload: UploadedFile, kind: str, owner_id: int) -> StoredFile:
    data, content_type = process_image(upload, kind)
    path = f"{kind}/{owner_id}/{uuid.uuid4().hex}.webp"
    get_storage().upload(settings.SUPABASE_BUCKET_PUBLIC, path, data, content_type)
    return StoredFile(settings.SUPABASE_BUCKET_PUBLIC, path, content_type, len(data))


def store_private_document(upload: UploadedFile, kind: str, owner_id: int) -> StoredFile:
    data, content_type, ext = validate_document(upload)
    path = f"{kind}/{owner_id}/{uuid.uuid4().hex}.{ext}"
    get_storage().upload(settings.SUPABASE_BUCKET_PRIVATE, path, data, content_type)
    return StoredFile(settings.SUPABASE_BUCKET_PRIVATE, path, content_type, len(data))


def public_url(path: str | None) -> str | None:
    return get_storage().public_url(path) if path else None


def delete_public(path: str | None) -> None:
    if path:
        get_storage().delete(settings.SUPABASE_BUCKET_PUBLIC, path)


def delete_private(path: str | None) -> None:
    if path:
        get_storage().delete(settings.SUPABASE_BUCKET_PRIVATE, path)
