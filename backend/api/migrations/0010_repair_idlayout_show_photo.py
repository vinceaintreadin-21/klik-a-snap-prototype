from django.db import migrations


def repair_show_photo(apps, schema_editor):
    if schema_editor.connection.vendor != "postgresql":
        return

    schema_editor.execute("""
        ALTER TABLE public.id_layouts
        ADD COLUMN IF NOT EXISTS show_photo boolean NOT NULL DEFAULT TRUE
    """)


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0009_deferred_order_row"),
    ]

    operations = [
        migrations.RunPython(
            repair_show_photo,
            reverse_code=migrations.RunPython.noop,
        ),
    ]