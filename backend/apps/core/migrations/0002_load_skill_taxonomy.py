from django.db import migrations


def load(apps, schema_editor):
    from apps.core.taxonomy import load_taxonomy

    load_taxonomy(apps.get_model("core", "Skill"), apps.get_model("core", "SkillAlias"))


class Migration(migrations.Migration):
    dependencies = [("core", "0001_initial")]
    operations = [migrations.RunPython(load, migrations.RunPython.noop)]
