from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("api", "0009_deferred_order_row"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
                ALTER TABLE public.id_layouts
                ADD COLUMN IF NOT EXISTS show_photo
                boolean NOT NULL DEFAULT TRUE;
            """,
            # The model state already includes show_photo from migration 0003.
            # Keep the physical column if this migration is rolled back.
            reverse_sql=migrations.RunSQL.noop,
        ),
    ]