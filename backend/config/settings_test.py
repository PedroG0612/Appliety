"""Test settings: same PostgreSQL server (a separate, temporary test database),
in-memory Storage (no network), synchronous matching and fast password hashing."""
from .settings import *  # noqa: F401,F403

STORAGE_BACKEND = "memory"
MATCHING_ASYNC = False
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
REST_FRAMEWORK = {**REST_FRAMEWORK, "DEFAULT_THROTTLE_CLASSES": []}  # noqa: F405
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "tests"}}
