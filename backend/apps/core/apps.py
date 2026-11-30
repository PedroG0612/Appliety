from django.apps import AppConfig
from django.db.models.signals import post_migrate


def enable_row_level_security(sender, using="default", **kwargs):
    """Supabase exposes the public schema through its Data API (PostgREST).

    Django connects as the table owner, which bypasses RLS. Enabling RLS with no
    policies therefore blocks the anon/authenticated API roles completely while
    Django keeps full access, so the database can only be reached through Django.
    """
    from django.db import connections

    conn = connections[using]
    if conn.vendor != "postgresql":
        return
    with conn.cursor() as cur:
        cur.execute(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND rowsecurity = false"
        )
        for (table,) in cur.fetchall():
            cur.execute(f'ALTER TABLE public."{table}" ENABLE ROW LEVEL SECURITY')


class CoreConfig(AppConfig):
    name = "apps.core"
    label = "core"

    def ready(self):
        post_migrate.connect(enable_row_level_security, dispatch_uid="appliety_enable_rls")
