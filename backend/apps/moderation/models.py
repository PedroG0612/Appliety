from django.conf import settings
from django.db import models


class Report(models.Model):
    class TargetType(models.TextChoices):
        POST = "POST", "Publicação"
        COMMENT = "COMMENT", "Comentário"
        JOB = "JOB", "Vaga"
        USER = "USER", "Usuário"

    class Reason(models.TextChoices):
        SPAM = "SPAM", "Spam"
        OFFENSIVE = "OFENSIVO", "Conteúdo ofensivo"
        FRAUD = "FRAUDE", "Fraude ou golpe"
        DISCRIMINATION = "DISCRIMINACAO", "Discriminação"
        FAKE = "FALSO", "Informação falsa"
        OTHER = "OUTRO", "Outro"

    class Status(models.TextChoices):
        OPEN = "ABERTA", "Aberta"
        RESOLVED = "RESOLVIDA", "Resolvida"
        DISMISSED = "DESCARTADA", "Descartada"

    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="reports_made")
    target_type = models.CharField(max_length=10, choices=TargetType.choices)
    target_id = models.BigIntegerField()
    reason = models.CharField(max_length=14, choices=Reason.choices)
    details = models.TextField(blank=True, max_length=1000)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN, db_index=True)
    resolution_note = models.CharField(max_length=500, blank=True)
    action_taken = models.CharField(max_length=40, blank=True)
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="reports_reviewed")
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["reporter", "target_type", "target_id"], condition=models.Q(status="ABERTA"), name="unique_open_report_per_reporter"
            )
        ]


class AdminActionLog(models.Model):
    """Audit trail of administrative actions."""

    admin = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="admin_actions")
    action = models.CharField(max_length=60)
    target_type = models.CharField(max_length=20)
    target_id = models.BigIntegerField(null=True)
    note = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
