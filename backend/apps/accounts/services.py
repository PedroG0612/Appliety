"""Account workflows: registration, email confirmation, password reset, deletion."""
from __future__ import annotations

from django.conf import settings
from django.contrib.auth import password_validation
from django.db import transaction
from django.utils import timezone

from apps.core.exceptions import ServiceError

from . import emails
from .models import AccountToken, User


def _validate_password(password: str, user: User | None = None) -> None:
    from django.core.exceptions import ValidationError

    try:
        password_validation.validate_password(password, user)
    except ValidationError as exc:
        raise ServiceError(" ".join(exc.messages), code="weak_password") from exc


@transaction.atomic
def register_candidate(*, email: str, password: str, full_name: str) -> User:
    from apps.profiles.models import CandidateProfile

    email = email.strip().lower()
    if User.objects.filter(email=email).exists():
        raise ServiceError("Já existe uma conta com este e-mail.", code="email_taken")
    user = User(email=email, role=User.Role.CANDIDATE)
    _validate_password(password, user)
    user.set_password(password)
    user.save()
    CandidateProfile.objects.create(user=user, full_name=full_name.strip())
    transaction.on_commit(lambda: send_confirmation(user))
    return user


@transaction.atomic
def register_company(*, email: str, password: str, company: dict) -> User:
    from apps.companies.models import CompanyProfile
    from apps.companies.verification import normalize_cnpj, validate_cnpj

    email = email.strip().lower()
    if User.objects.filter(email=email).exists():
        raise ServiceError("Já existe uma conta com este e-mail.", code="email_taken")
    cnpj = normalize_cnpj(company["cnpj"])
    if not validate_cnpj(cnpj):
        raise ServiceError("CNPJ inválido. Confira os 14 dígitos.", code="invalid_cnpj")
    if CompanyProfile.objects.filter(cnpj=cnpj).exists():
        raise ServiceError("Este CNPJ já está cadastrado na Appliety.", code="cnpj_taken")
    user = User(email=email, role=User.Role.COMPANY)
    _validate_password(password, user)
    user.set_password(password)
    user.save()
    profile = CompanyProfile.objects.create(
        user=user, cnpj=cnpj,
        name=company.get("trade_name") or company["legal_name"],
        legal_name=company["legal_name"], trade_name=company.get("trade_name", ""),
        representative_name=company["representative_name"], representative_role=company.get("representative_role", ""),
        city=company.get("city", ""), state=company.get("state", ""), contact_email=email,
    )
    transaction.on_commit(lambda: send_confirmation(user))
    # Verification runs after commit; BrasilAPI failures never block registration.
    from apps.companies.verification import start_verification

    transaction.on_commit(lambda: start_verification(profile.pk))
    return user


def send_confirmation(user: User) -> None:
    if user.email_verified:
        return
    raw = AccountToken.issue(user, AccountToken.Purpose.CONFIRM_EMAIL, settings.EMAIL_CONFIRMATION_TTL)
    emails.send_confirmation(user, raw)


def _consume(raw: str, purpose: str) -> AccountToken:
    token = (
        AccountToken.objects.select_for_update().select_related("user")
        .filter(token_hash=AccountToken.hash(raw or ""), purpose=purpose).first()
    )
    if token is None or not token.is_valid:
        raise ServiceError("Link inválido ou expirado. Solicite um novo.", code="invalid_token")
    token.used_at = timezone.now()
    token.save(update_fields=["used_at"])
    return token


@transaction.atomic
def confirm_email(raw: str) -> User:
    token = _consume(raw, AccountToken.Purpose.CONFIRM_EMAIL)
    user = token.user
    user.email_verified = True
    user.save(update_fields=["email_verified"])
    return user


def request_password_reset(email: str) -> None:
    """Always succeeds silently: the response never reveals whether the email exists."""
    user = User.objects.filter(email=(email or "").strip().lower(), is_active=True).first()
    if user is None:
        return
    raw = AccountToken.issue(user, AccountToken.Purpose.RESET_PASSWORD, settings.PASSWORD_RESET_TTL)
    emails.send_password_reset(user, raw)


@transaction.atomic
def reset_password(raw: str, new_password: str) -> User:
    token = _consume(raw, AccountToken.Purpose.RESET_PASSWORD)
    user = token.user
    _validate_password(new_password, user)
    user.set_password(new_password)
    user.save(update_fields=["password"])
    # Any other outstanding reset links stop working.
    AccountToken.objects.filter(user=user, purpose=AccountToken.Purpose.RESET_PASSWORD, used_at__isnull=True).update(used_at=timezone.now())
    return user


def change_password(user: User, current: str, new: str) -> None:
    if not user.check_password(current):
        raise ServiceError("A senha atual está incorreta.", code="wrong_password")
    _validate_password(new, user)
    user.set_password(new)
    user.save(update_fields=["password"])


@transaction.atomic
def delete_account(user: User, password: str) -> None:
    """LGPD: removes the account, its profile data and its stored files."""
    from apps.core import storage

    if not user.check_password(password):
        raise ServiceError("Senha incorreta.", code="wrong_password")
    if user.is_platform_admin:
        raise ServiceError("Contas de administrador não podem ser removidas por aqui.")
    public_paths, private_paths = [], []
    if user.is_candidate and hasattr(user, "candidate_profile"):
        p = user.candidate_profile
        public_paths += [p.avatar_path, p.cover_path]
        private_paths += [p.cv_path] + list(p.applications.exclude(cv_path="").values_list("cv_path", flat=True))
    if user.is_company and hasattr(user, "company_profile"):
        c = user.company_profile
        public_paths += [c.logo_path, c.cover_path]
        if hasattr(c, "verification"):
            private_paths += list(c.verification.documents.values_list("path", flat=True))
    public_paths += list(user.posts.exclude(image_path="").values_list("image_path", flat=True))
    user.delete()

    def _cleanup():
        for path in filter(None, public_paths):
            storage.delete_public(path)
        for path in filter(None, set(private_paths)):
            storage.delete_private(path)

    transaction.on_commit(_cleanup)
