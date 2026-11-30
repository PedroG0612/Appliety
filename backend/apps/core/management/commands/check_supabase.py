"""End-to-end check of the Supabase integration. Prints results, never secret values."""
import time
import uuid

import requests
from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import connection

from apps.core.storage import SupabaseStorage


class Command(BaseCommand):
    help = "Verifica conexão com o PostgreSQL, pgvector, RLS e o Supabase Storage (upload, download, privacidade)."

    def ok(self, msg):
        self.stdout.write(self.style.SUCCESS(f"  OK   {msg}"))

    def fail(self, msg):
        self.failures += 1
        self.stdout.write(self.style.ERROR(f"  FALHA {msg}"))

    def handle(self, *args, **options):
        self.failures = 0
        self.stdout.write("Banco de dados")
        with connection.cursor() as cur:
            start = time.perf_counter()
            cur.execute("SELECT 1")
            self.ok(f"conexão PostgreSQL ({(time.perf_counter() - start) * 1000:.0f} ms por consulta)")
            cur.execute("SELECT extversion FROM pg_extension WHERE extname = 'vector'")
            row = cur.fetchone()
            self.ok(f"pgvector habilitado (versão {row[0]})") if row else self.fail("pgvector não habilitado")
            cur.execute("SELECT count(*) FROM pg_tables WHERE schemaname='public'")
            total = cur.fetchone()[0]
            cur.execute("SELECT count(*) FROM pg_tables WHERE schemaname='public' AND rowsecurity = false")
            open_tables = cur.fetchone()[0]
            self.ok(f"{total} tabelas; RLS ativo em todas") if open_tables == 0 else self.fail(f"{open_tables} tabela(s) sem RLS")
            cur.execute("SELECT count(*) FROM django_migrations")
            self.ok(f"{cur.fetchone()[0]} migrações aplicadas")

        self.stdout.write("Storage")
        storage = SupabaseStorage()
        buckets = {b["name"]: b for b in storage.list_buckets()}
        for name, public in [(settings.SUPABASE_BUCKET_PUBLIC, True), (settings.SUPABASE_BUCKET_PRIVATE, False)]:
            if name not in buckets:
                self.fail(f"bucket '{name}' não existe (rode: python manage.py setup_storage)")
            elif buckets[name]["public"] != public:
                self.fail(f"bucket '{name}' deveria ser {'público' if public else 'privado'}")
            else:
                self.ok(f"bucket '{name}' ({'público' if public else 'privado'})")
        if self.failures:
            return
        path = f"_healthcheck/{uuid.uuid4().hex}.pdf"
        payload = b"%PDF-1.4\n% Appliety healthcheck\n"
        try:
            storage.upload(settings.SUPABASE_BUCKET_PRIVATE, path, payload, "application/pdf")
            self.ok("upload no bucket privado")
            data = storage.download(settings.SUPABASE_BUCKET_PRIVATE, path)
            self.ok("download autenticado pelo Django") if data == payload else self.fail("conteúdo baixado difere")
            anon = requests.get(f"{settings.SUPABASE_URL}/storage/v1/object/public/{settings.SUPABASE_BUCKET_PRIVATE}/{path}", timeout=15)
            self.ok(f"acesso público ao arquivo privado bloqueado (HTTP {anon.status_code})") if anon.status_code >= 400 else self.fail("arquivo privado acessível publicamente!")
            no_key = requests.get(f"{settings.SUPABASE_URL}/storage/v1/object/{settings.SUPABASE_BUCKET_PRIVATE}/{path}", timeout=15)
            self.ok(f"acesso sem chave bloqueado (HTTP {no_key.status_code})") if no_key.status_code >= 400 else self.fail("arquivo acessível sem autenticação!")
            signed = storage.signed_url(path, 60)
            via_signed = requests.get(signed, timeout=15)
            self.ok("URL assinada temporária funciona") if via_signed.ok and via_signed.content == payload else self.fail("URL assinada não funcionou")
        finally:
            storage.delete(settings.SUPABASE_BUCKET_PRIVATE, path)
        self.stdout.write(self.style.SUCCESS("Tudo certo.") if not self.failures else self.style.ERROR(f"{self.failures} falha(s)."))
