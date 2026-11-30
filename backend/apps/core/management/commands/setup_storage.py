"""Create/update the Supabase Storage buckets used by Appliety (idempotent)."""
from django.conf import settings
from django.core.management.base import BaseCommand

from apps.core.storage import SupabaseStorage

IMAGE_TYPES = ["image/webp", "image/jpeg", "image/png"]
DOCUMENT_TYPES = ["application/pdf", "image/jpeg", "image/png"]


class Command(BaseCommand):
    help = "Cria ou atualiza os buckets do Supabase Storage (público para imagens, privado para documentos)."

    def handle(self, *args, **options):
        storage = SupabaseStorage()
        public = storage.ensure_bucket(settings.SUPABASE_BUCKET_PUBLIC, True, settings.UPLOAD_MAX_IMAGE_BYTES, IMAGE_TYPES)
        private = storage.ensure_bucket(settings.SUPABASE_BUCKET_PRIVATE, False, settings.UPLOAD_MAX_DOCUMENT_BYTES, DOCUMENT_TYPES)
        self.stdout.write(self.style.SUCCESS(f"Bucket público '{settings.SUPABASE_BUCKET_PUBLIC}': {public}"))
        self.stdout.write(self.style.SUCCESS(f"Bucket privado '{settings.SUPABASE_BUCKET_PRIVATE}': {private}"))
