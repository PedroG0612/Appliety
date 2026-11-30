from django.conf import settings
from django.db import models
from django.db.models import Q


class Post(models.Model):
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="posts")
    content = models.TextField(max_length=3000)
    image_path = models.CharField(max_length=255, blank=True)
    is_hidden = models.BooleanField(default=False, help_text="Oculto pela moderação.")
    likes_count = models.PositiveIntegerField(default=0)
    comments_count = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
    edited = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["is_hidden", "-created_at"]), models.Index(fields=["author", "-created_at"])]


class PostLike(models.Model):
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="likes")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="post_likes")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["post", "user"], name="unique_post_like")]


class Comment(models.Model):
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="comments")
    content = models.TextField(max_length=1500)
    is_hidden = models.BooleanField(default=False)
    edited = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [models.Index(fields=["post", "created_at"])]


class Connection(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDENTE", "Pendente"
        ACCEPTED = "ACEITA", "Aceita"
        REJECTED = "RECUSADA", "Recusada"

    requester = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="connections_sent")
    addressee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="connections_received")
    # "smallid:bigid" — makes A→B and B→A the same pair for the uniqueness rule.
    pair_key = models.CharField(max_length=41)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    created_at = models.DateTimeField(auto_now_add=True)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["pair_key"], condition=Q(status__in=["PENDENTE", "ACEITA"]), name="unique_active_connection_pair"
            ),
            models.CheckConstraint(condition=~Q(requester=models.F("addressee")), name="no_self_connection"),
        ]
        indexes = [models.Index(fields=["addressee", "status"]), models.Index(fields=["requester", "status"])]

    @staticmethod
    def make_pair_key(a_id: int, b_id: int) -> str:
        low, high = sorted((a_id, b_id))
        return f"{low}:{high}"
