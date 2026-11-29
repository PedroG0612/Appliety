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


# Notification types grouped into the categories the user can see and mute.
CATEGORY_TYPES: dict[str, set[str]] = {
    "applications": {Notification.Type.APPLICATION_RECEIVED, Notification.Type.APPLICATION_STATUS},
    "connections": {Notification.Type.CONNECTION_REQUEST, Notification.Type.CONNECTION_ACCEPTED},
    "messages": {Notification.Type.MESSAGE},
    "social": {Notification.Type.POST_LIKE, Notification.Type.POST_COMMENT},
    "recommendations": {Notification.Type.RECOMMENDATION},
}
TYPE_CATEGORY = {t: cat for cat, types in CATEGORY_TYPES.items() for t in types}
# Verification and moderation notices are account-critical and can never be muted.
MUTABLE_CATEGORIES = tuple(CATEGORY_TYPES)


class NotificationPreference(models.Model):
    """Which in-app notification categories a user wants to receive (all on by default)."""

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notification_preference")
    applications = models.BooleanField(default=True)
    connections = models.BooleanField(default=True)
    messages = models.BooleanField(default=True)
    social = models.BooleanField(default=True)
    recommendations = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    def allows(self, type_: str) -> bool:
        category = TYPE_CATEGORY.get(type_)
        return True if category is None else getattr(self, category)
