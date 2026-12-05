from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("api", "0008_proofing_review_workflow"),
    ]

    operations = [
        migrations.CreateModel(
            name="DeferredOrderRow",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("row_number", models.PositiveIntegerField()),
                ("raw_data", models.JSONField(blank=True, default=dict)),
                ("errors", models.JSONField(blank=True, default=list)),
                ("resolved_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("order", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="deferred_rows", to="api.order")),
                ("resolved_subject", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="resolved_deferred_rows", to="api.subject")),
            ],
            options={
                "db_table": "deferred_order_rows",
                "ordering": ["row_number", "id"],
            },
        ),
        migrations.AddConstraint(
            model_name="deferredorderrow",
            constraint=models.UniqueConstraint(fields=("order", "row_number"), name="uniq_deferred_row_per_order"),
        ),
        migrations.AddIndex(
            model_name="deferredorderrow",
            index=models.Index(fields=["order", "resolved_at"], name="deferred_order_resolved"),
        ),
    ]
