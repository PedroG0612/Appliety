"""Integration tests against the real Supabase project (database + Storage).

They create and delete their own objects (prefix `_tests/`) and never touch app data.
"""
import uuid

import pytest
import requests
from django.conf import settings
from django.db import connection

from apps.core.storage import SupabaseStorage

pytestmark = [pytest.mark.supabase, pytest.mark.django_db]


def test_postgres_connection_and_pgvector():
    with connection.cursor() as cur:
        cur.execute("SELECT version()")
        assert "PostgreSQL" in cur.fetchone()[0]
        cur.execute("SELECT extversion FROM pg_extension WHERE extname='vector'")
        assert cur.fetchone() is not None
        cur.execute("SELECT '[1,0,0]'::vector <=> '[0,1,0]'::vector")
        assert cur.fetchone()[0] == pytest.approx(1.0)


def test_rls_enabled_on_all_tables():
    with connection.cursor() as cur:
        cur.execute("SELECT count(*) FROM pg_tables WHERE schemaname='public' AND rowsecurity = false")
        assert cur.fetchone()[0] == 0


def test_migrations_created_core_tables():
    tables = set(connection.introspection.table_names())
    for t in ("accounts_user", "profiles_candidateprofile", "companies_companyprofile", "jobs_job", "jobs_application",
              "matching_matchresult", "matching_candidateembedding", "social_post", "messaging_message", "notifications_notification"):
        assert t in tables


@pytest.fixture
def storage():
    return SupabaseStorage()


def test_buckets_have_expected_visibility(storage):
    buckets = {b["name"]: b for b in storage.list_buckets()}
    assert buckets[settings.SUPABASE_BUCKET_PUBLIC]["public"] is True
    assert buckets[settings.SUPABASE_BUCKET_PRIVATE]["public"] is False


def test_private_upload_download_and_protection(storage):
    path = f"_tests/{uuid.uuid4().hex}.pdf"
    data = b"%PDF-1.4 teste"
    storage.upload(settings.SUPABASE_BUCKET_PRIVATE, path, data, "application/pdf")
    try:
        assert storage.download(settings.SUPABASE_BUCKET_PRIVATE, path) == data
        public_try = requests.get(f"{settings.SUPABASE_URL}/storage/v1/object/public/{settings.SUPABASE_BUCKET_PRIVATE}/{path}", timeout=20)
        assert public_try.status_code >= 400
        anon_try = requests.get(f"{settings.SUPABASE_URL}/storage/v1/object/{settings.SUPABASE_BUCKET_PRIVATE}/{path}", timeout=20)
        assert anon_try.status_code >= 400
        signed = requests.get(storage.signed_url(path, 30), timeout=20)
        assert signed.ok and signed.content == data
    finally:
        storage.delete(settings.SUPABASE_BUCKET_PRIVATE, path)


def test_public_bucket_serves_images(storage):
    path = f"_tests/{uuid.uuid4().hex}.webp"
    storage.upload(settings.SUPABASE_BUCKET_PUBLIC, path, b"RIFF0000WEBPVP8 ", "image/webp")
    try:
        assert requests.get(storage.public_url(path), timeout=20).ok
    finally:
        storage.delete(settings.SUPABASE_BUCKET_PUBLIC, path)


def test_bucket_rejects_disallowed_types(storage):
    from apps.core.storage import StorageError

    with pytest.raises(StorageError):
        storage.upload(settings.SUPABASE_BUCKET_PRIVATE, f"_tests/{uuid.uuid4().hex}.exe", b"MZ", "application/x-msdownload")
