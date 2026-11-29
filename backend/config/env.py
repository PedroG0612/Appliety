"""Environment loading and validation.

Values are read from ``backend/.env``. Missing or malformed variables stop the
server with a message that names the variable but never prints its value.
"""
from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlparse

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env", override=False)

REQUIRED = [
    "DJANGO_SECRET_KEY", "DJANGO_DEBUG", "DJANGO_ALLOWED_HOSTS", "DJANGO_ENV",
    "FRONTEND_URL", "CORS_ALLOWED_ORIGINS", "CSRF_TRUSTED_ORIGINS",
    "DATABASE_URL", "DATABASE_SSLMODE", "DATABASE_CONN_MAX_AGE",
    "SUPABASE_URL", "SUPABASE_SECRET_KEY",
    "SUPABASE_BUCKET_PUBLIC", "SUPABASE_BUCKET_PRIVATE", "SUPABASE_SIGNED_URL_EXPIRES",
    "UPLOAD_MAX_IMAGE_MB", "UPLOAD_MAX_DOCUMENT_MB",
    "EMAIL_BACKEND", "DEFAULT_FROM_EMAIL",
    "EMAIL_CONFIRMATION_TOKEN_HOURS", "PASSWORD_RESET_TOKEN_HOURS",
    "BRASILAPI_BASE_URL", "BRASILAPI_TIMEOUT_SECONDS", "BRASILAPI_CACHE_HOURS",
    "MATCHING_EMBEDDING_MODEL", "MATCHING_USE_PGVECTOR",
]
INT_VARS = [
    "DATABASE_CONN_MAX_AGE", "SUPABASE_SIGNED_URL_EXPIRES", "UPLOAD_MAX_IMAGE_MB",
    "UPLOAD_MAX_DOCUMENT_MB", "EMAIL_CONFIRMATION_TOKEN_HOURS", "PASSWORD_RESET_TOKEN_HOURS",
    "BRASILAPI_TIMEOUT_SECONDS", "BRASILAPI_CACHE_HOURS",
]
BOOL_VARS = ["DJANGO_DEBUG", "MATCHING_USE_PGVECTOR"]


def get(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, default)
    return value.strip() if isinstance(value, str) else value  # type: ignore[return-value]


def get_bool(name: str, default: bool = False) -> bool:
    value = get(name)
    if value is None or value == "":
        return default
    return value.lower() in {"1", "true", "yes", "on"}


def get_int(name: str, default: int = 0) -> int:
    value = get(name)
    return int(value) if value not in (None, "") else default


def get_list(name: str) -> list[str]:
    return [item.strip() for item in (get(name) or "").split(",") if item.strip()]


def validate() -> None:
    """Fail fast with a clear, value-free message."""
    missing = [name for name in REQUIRED if not get(name)]
    if missing:
        raise ImproperlyConfigured(
            "Variáveis ausentes em backend/.env: " + ", ".join(missing)
            + ". Veja backend/.env.example."
        )
    problems: list[str] = []
    for name in INT_VARS:
        try:
            int(get(name))
        except ValueError:
            problems.append(f"{name} deve ser um número inteiro")
    for name in BOOL_VARS:
        if get(name).lower() not in {"true", "false", "1", "0", "yes", "no", "on", "off"}:
            problems.append(f"{name} deve ser true ou false")
    if get("DJANGO_ENV") not in {"development", "production"}:
        problems.append("DJANGO_ENV deve ser 'development' ou 'production'")
    db = urlparse(get("DATABASE_URL"))
    if db.scheme not in {"postgres", "postgresql"} or not db.hostname:
        problems.append("DATABASE_URL não é uma URL PostgreSQL válida")
    supa = urlparse(get("SUPABASE_URL"))
    if supa.scheme != "https" or not supa.hostname:
        problems.append("SUPABASE_URL deve começar com https://")
    if not get("SUPABASE_SECRET_KEY").startswith(("sb_secret_", "eyJ")):
        problems.append("SUPABASE_SECRET_KEY não parece uma chave secreta do Supabase")
    if get("DJANGO_ENV") == "production" and get_bool("DJANGO_DEBUG"):
        problems.append("DJANGO_DEBUG deve ser false em produção")
    if problems:
        raise ImproperlyConfigured("Configuração inválida em backend/.env: " + "; ".join(problems))
