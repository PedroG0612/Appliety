from django.conf import settings
from django.db import models


class Notification(models.Model):
    class Type(models.TextChoices):
        CONNECTION_REQUEST = "CONNECTION_REQUEST", "Pedido de conexão"
        CONNECTION_ACCEPTED = "CONNECTION_ACCEPTED", "Conexão aceita"
        MESSAGE = "MESSAGE", "Nova mensagem"
        POST_LIKE = "POST_LIKE", "Curtida"
        POST_COMMENT = "POST_COMMENT", "Comentário"
        APPLICATION_RECEIVED = "APPLICATION_RECEIVED", "Nova candidatura"
        APPLICATION_STATUS = "APPLICATION_STATUS", "Atualização de candidatura"
        VERIFICATION = "VERIFICATION", "Verificação da empresa"
        RECOMMENDATION = "RECOMMENDATION", "Nova recomendação"
        MODERATION = "MODERATION", "Moderação"

    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    type = models.CharField(max_length=24, choices=Type.choices)
    title = models.CharField(max_length=160)
    body = models.CharField(max_length=300, blank=True)
    link = models.CharField(max_length=200, blank=True, help_text="Rota do frontend.")
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["recipient", "read_at"]), models.Index(fields=["recipient", "-created_at"])]
