"""Django settings for Appliety. All configuration comes from backend/.env."""
from __future__ import annotations

import os
import sys
from datetime import timedelta

import dj_database_url

from . import env

env.validate()

BASE_DIR = env.BASE_DIR
SECRET_KEY = env.get("DJANGO_SECRET_KEY")
DEBUG = env.get_bool("DJANGO_DEBUG")
APP_ENV = env.get("DJANGO_ENV")
ALLOWED_HOSTS = env.get_list("DJANGO_ALLOWED_HOSTS")
FRONTEND_URL = env.get("FRONTEND_URL").rstrip("/")

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.auth",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.postgres",
    "rest_framework",
    "corsheaders",
    "apps.core",
    "apps.accounts",
    "apps.profiles",
    "apps.companies",
    "apps.jobs",
    "apps.matching",
    "apps.social",
    "apps.messaging",
    "apps.notifications",
    "apps.moderation",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {"context_processors": ["django.template.context_processors.request"]},
    }
]

# --- Database: Supabase PostgreSQL through the session pooler -------------
DATABASES = {
    "default": dj_database_url.parse(
        env.get("DATABASE_URL"),
        conn_max_age=env.get_int("DATABASE_CONN_MAX_AGE", 60),
        conn_health_checks=True,
    )
}
DATABASES["default"].setdefault("OPTIONS", {})["sslmode"] = env.get("DATABASE_SSLMODE")
# Supabase transaction pooler (port 6543): no prepared statements or server-side cursors.
if str(DATABASES["default"].get("PORT")) == "6543":
    DATABASES["default"]["OPTIONS"]["prepare_threshold"] = None
    DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = True
# The development server handles every request in a new thread, so persistent connections
# would be left open by finished threads until the Supabase session pooler runs out of
# clients (EMAXCONNSESSION). Close them at the end of each request under runserver.
if len(sys.argv) > 1 and sys.argv[1] == "runserver":
    DATABASES["default"]["CONN_MAX_AGE"] = 0
# On Vercel every concurrent request may run in its own serverless instance, and frozen
# instances keep their persistent connection open. A traffic burst then exhausts the
# Supabase pooler clients and every query fails with 500 until those connections time out.
# Close the connection at the end of each request there; the pooler does the reuse.
if os.environ.get("VERCEL"):
    DATABASES["default"]["CONN_MAX_AGE"] = 0
DATABASES["default"]["TEST"] = {"NAME": "appliety_test"}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.ScryptPasswordHasher",
]

LANGUAGE_CODE = "pt-br"
TIME_ZONE = "America/Sao_Paulo"
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# --- Sessions, CSRF, CORS (React on a different port, same site) ---------
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_AGE = 60 * 60 * 24 * 14
SESSION_COOKIE_SECURE = APP_ENV == "production"
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = APP_ENV == "production"
CSRF_COOKIE_HTTPONLY = False  # React reads it to send X-CSRFToken
CSRF_TRUSTED_ORIGINS = env.get_list("CSRF_TRUSTED_ORIGINS")
CORS_ALLOWED_ORIGINS = env.get_list("CORS_ALLOWED_ORIGINS")
CORS_ALLOW_CREDENTIALS = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"
if APP_ENV == "production":
    SECURE_SSL_REDIRECT = True
    SECURE_HSTS_SECONDS = 60 * 60 * 24 * 30
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# --- REST framework ---------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_PAGINATION_CLASS": "apps.core.pagination.StandardPagination",
    "PAGE_SIZE": 20,
    "EXCEPTION_HANDLER": "apps.core.exceptions.exception_handler",
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.AnonRateThrottle",
        "rest_framework.throttling.UserRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "anon": "120/min",
        "user": "600/min",
        "login": "10/min",
        "register": "10/hour",
        "password_reset": "5/hour",
        "resend_confirmation": "5/hour",
        "cnpj_lookup": "20/hour",
        "messages": "60/min",
    },
}

CACHES = {
    "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "appliety"}
}

# --- Email --------------------------------------------------------------
EMAIL_BACKEND = env.get("EMAIL_BACKEND")
EMAIL_HOST = env.get("EMAIL_HOST", "")
EMAIL_PORT = env.get_int("EMAIL_PORT", 587)
EMAIL_USE_TLS = env.get_bool("EMAIL_USE_TLS", True)
EMAIL_HOST_USER = env.get("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = env.get("EMAIL_HOST_PASSWORD", "")
EMAIL_TIMEOUT = 15
DEFAULT_FROM_EMAIL = env.get("DEFAULT_FROM_EMAIL")
EMAIL_CONFIRMATION_TTL = timedelta(hours=env.get_int("EMAIL_CONFIRMATION_TOKEN_HOURS", 24))
PASSWORD_RESET_TTL = timedelta(hours=env.get_int("PASSWORD_RESET_TOKEN_HOURS", 1))

# --- Supabase Storage -----------------------------------------------------
SUPABASE_URL = env.get("SUPABASE_URL").rstrip("/")
SUPABASE_SECRET_KEY = env.get("SUPABASE_SECRET_KEY")
SUPABASE_BUCKET_PUBLIC = env.get("SUPABASE_BUCKET_PUBLIC")
SUPABASE_BUCKET_PRIVATE = env.get("SUPABASE_BUCKET_PRIVATE")
SUPABASE_SIGNED_URL_EXPIRES = env.get_int("SUPABASE_SIGNED_URL_EXPIRES", 300)
UPLOAD_MAX_IMAGE_BYTES = env.get_int("UPLOAD_MAX_IMAGE_MB", 5) * 1024 * 1024
UPLOAD_MAX_DOCUMENT_BYTES = env.get_int("UPLOAD_MAX_DOCUMENT_MB", 10) * 1024 * 1024
DATA_UPLOAD_MAX_MEMORY_SIZE = UPLOAD_MAX_DOCUMENT_BYTES + 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = UPLOAD_MAX_DOCUMENT_BYTES + 1024 * 1024

# --- BrasilAPI ------------------------------------------------------------
BRASILAPI_BASE_URL = env.get("BRASILAPI_BASE_URL").rstrip("/")
BRASILAPI_TIMEOUT_SECONDS = env.get_int("BRASILAPI_TIMEOUT_SECONDS", 10)
BRASILAPI_CACHE_HOURS = env.get_int("BRASILAPI_CACHE_HOURS", 24)

# --- LinkedIn (optional: without the client id/secret the feature is hidden) ----------
LINKEDIN_CLIENT_ID = env.get("LINKEDIN_CLIENT_ID", "")
LINKEDIN_CLIENT_SECRET = env.get("LINKEDIN_CLIENT_SECRET", "")
# Must match a Redirect URL registered on the LinkedIn app. Default: <this host>/api/linkedin/callback/
LINKEDIN_REDIRECT_URI = env.get("LINKEDIN_REDIRECT_URI", "")

# --- Matching ---------------------------------------------------------------
MATCHING_EMBEDDING_MODEL = env.get("MATCHING_EMBEDDING_MODEL")
MATCHING_USE_PGVECTOR = env.get_bool("MATCHING_USE_PGVECTOR")
MATCHING_EMBEDDING_DIM = 384
# Run recomputation in a background thread after each commit. Tests turn this off
# and call the queue processor directly so results are deterministic.
MATCHING_ASYNC = True
MATCHING_CANDIDATE_POOL = 300  # nearest neighbours pre-filtered by pgvector

# --- Demo accounts ----------------------------------------------------------
DEMO_ADMIN_EMAIL = env.get("DEMO_ADMIN_EMAIL", "")
DEMO_ADMIN_PASSWORD = env.get("DEMO_ADMIN_PASSWORD", "")
DEMO_USER_PASSWORD = env.get("DEMO_USER_PASSWORD", "")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "loggers": {
        "appliety": {"handlers": ["console"], "level": "INFO"},
        "django.request": {"handlers": ["console"], "level": "WARNING"},
    },
}
