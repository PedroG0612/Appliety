import hashlib
import secrets

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone


class UserManager(BaseUserManager):
    use_in_migrations = True

    def create_user(self, email, password=None, **extra):
        if not email:
            raise ValueError("O e-mail é obrigatório.")
        user = self.model(email=self.normalize_email(email).lower(), **extra)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra):
        extra.update(role=User.Role.ADMIN, is_staff=True, is_superuser=True, email_verified=True)
        return self.create_user(email, password, **extra)


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        CANDIDATE = "CANDIDATE", "Candidato"
        COMPANY = "COMPANY", "Empresa"
        ADMIN = "ADMIN", "Administrador"

    email = models.EmailField(unique=True)
    role = models.CharField(max_length=10, choices=Role.choices, db_index=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    email_verified = models.BooleanField(default=False)
    is_demo = models.BooleanField(default=False, help_text="Conta fictícia criada por setup_demo_accounts.")
    date_joined = models.DateTimeField(default=timezone.now)
    suspended_reason = models.CharField(max_length=300, blank=True)

    objects = UserManager()
    USERNAME_FIELD = "email"
    REQUIRED_FIELDS: list[str] = []

    class Meta:
        indexes = [models.Index(fields=["role", "is_active"])]

    def __str__(self):
        return self.email

    @property
    def is_candidate(self) -> bool:
        return self.role == self.Role.CANDIDATE

    @property
    def is_company(self) -> bool:
        return self.role == self.Role.COMPANY

    @property
    def is_platform_admin(self) -> bool:
        return self.role == self.Role.ADMIN and self.is_staff

    @property
    def display_name(self) -> str:
        if self.is_candidate and hasattr(self, "candidate_profile"):
            return self.candidate_profile.full_name
        if self.is_company and hasattr(self, "company_profile"):
            return self.company_profile.name
        return "Administração Appliety" if self.role == self.Role.ADMIN else self.email


class AccountToken(models.Model):
    """Single-use, time-limited token. Only the SHA-256 hash is stored."""

    class Purpose(models.TextChoices):
        CONFIRM_EMAIL = "CONFIRM_EMAIL", "Confirmação de e-mail"
        RESET_PASSWORD = "RESET_PASSWORD", "Redefinição de senha"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="tokens")
    purpose = models.CharField(max_length=20, choices=Purpose.choices)
    token_hash = models.CharField(max_length=64, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=["user", "purpose", "used_at"])]

    @staticmethod
    def hash(raw: str) -> str:
        return hashlib.sha256(raw.encode()).hexdigest()

    @classmethod
    def issue(cls, user: User, purpose: str, ttl) -> str:
        # Invalidate any earlier unused token for the same purpose.
        cls.objects.filter(user=user, purpose=purpose, used_at__isnull=True).update(used_at=timezone.now())
        raw = secrets.token_urlsafe(32)
        cls.objects.create(user=user, purpose=purpose, token_hash=cls.hash(raw), expires_at=timezone.now() + ttl)
        return raw

    @property
    def is_valid(self) -> bool:
        return self.used_at is None and self.expires_at > timezone.now()


class LinkedInAccount(models.Model):
    """A member's LinkedIn connection, used to publish feed posts on LinkedIn too.

    The access token is stored encrypted (see apps.accounts.linkedin) and is never
    returned by the API. LinkedIn tokens last 60 days; after that the user reconnects.
    """

    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="linkedin_account")
    member_id = models.CharField(max_length=64)
    name = models.CharField(max_length=150, blank=True)
    access_token_encrypted = models.TextField()
    expires_at = models.DateTimeField()
    connected_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    @property
    def is_expired(self) -> bool:
        return self.expires_at <= timezone.now()
