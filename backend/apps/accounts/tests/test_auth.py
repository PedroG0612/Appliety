import re
from datetime import timedelta
from unittest import mock

import pytest
from django.core import mail
from django.utils import timezone

from apps.accounts.models import AccountToken, User

pytestmark = pytest.mark.django_db


def _token_from_mail(index=-1):
    return re.search(r"token=([\w-]+)", mail.outbox[index].body).group(1)


def test_candidate_registration_logs_in_and_sends_confirmation(api):
    r = api.post("/api/auth/register/candidate/", {"email": "Ana@Test.local", "password": "Senha-forte-123", "full_name": "Ana Teste", "accept_terms": True}, format="json")
    assert r.status_code == 201
    assert r.data["role"] == "CANDIDATE" and r.data["email_verified"] is False
    assert User.objects.get(email="ana@test.local").candidate_profile.full_name == "Ana Teste"
    assert len(mail.outbox) == 1 and "/confirmar-email?token=" in mail.outbox[0].body
    assert api.get("/api/auth/me/").data["user"]["email"] == "ana@test.local"


def test_registration_validation(api):
    r = api.post("/api/auth/register/candidate/", {"email": "x@test.local", "password": "12345678", "full_name": "Ana", "accept_terms": True}, format="json")
    assert r.status_code == 400  # numeric-only password rejected
    r = api.post("/api/auth/register/candidate/", {"email": "x@test.local", "password": "Senha-forte-123", "full_name": "Ana", "accept_terms": False}, format="json")
    assert r.status_code == 400 and "accept_terms" in r.data["errors"]


def test_duplicate_email(api, make_candidate):
    user = make_candidate()
    r = api.post("/api/auth/register/candidate/", {"email": user.email, "password": "Senha-forte-123", "full_name": "Outra", "accept_terms": True}, format="json")
    assert r.status_code == 400 and r.data["code"] == "email_taken"


@mock.patch("apps.companies.verification.lookup_cnpj")
def test_company_registration_validates_cnpj_and_starts_verification(lookup, api):
    from apps.companies.verification import LookupResult

    lookup.return_value = LookupResult("UNAVAILABLE")
    bad = api.post("/api/auth/register/company/", {
        "email": "rh@empresa.local", "password": "Senha-forte-123", "accept_terms": True, "legal_name": "Empresa X Ltda",
        "cnpj": "11.222.333/0001-00", "representative_name": "Maria Silva"}, format="json")
    assert bad.status_code == 400 and bad.data["code"] == "invalid_cnpj"
    ok = api.post("/api/auth/register/company/", {
        "email": "rh@empresa.local", "password": "Senha-forte-123", "accept_terms": True, "legal_name": "Empresa X Ltda",
        "cnpj": "11.222.333/0001-81", "representative_name": "Maria Silva"}, format="json")
    assert ok.status_code == 201
    company = User.objects.get(email="rh@empresa.local").company_profile
    assert company.cnpj == "11222333000181"
    # BrasilAPI unavailable: registration still succeeds and verification stays pending.
    company.refresh_from_db()
    assert company.verification_status == "PENDENTE"
    assert company.verification.api_status == "UNAVAILABLE"


def test_login_logout_and_wrong_password(api, make_candidate):
    user = make_candidate()
    assert api.post("/api/auth/login/", {"email": user.email, "password": "errada"}, format="json").status_code == 400
    r = api.post("/api/auth/login/", {"email": user.email.upper(), "password": "Senha-forte-123"}, format="json")
    assert r.status_code == 200 and r.data["id"] == user.id
    assert api.post("/api/auth/logout/").status_code == 204
    assert api.get("/api/auth/me/").data["user"] is None


def test_suspended_user_cannot_login(api, make_candidate):
    user = make_candidate()
    user.is_active = False
    user.save()
    r = api.post("/api/auth/login/", {"email": user.email, "password": "Senha-forte-123"}, format="json")
    assert r.status_code == 403


def test_email_confirmation_is_single_use_and_expires(api, make_candidate):
    from apps.accounts.services import send_confirmation

    user = make_candidate(verified=False)
    send_confirmation(user)
    token = _token_from_mail()
    assert api.post("/api/auth/confirm-email/", {"token": token}, format="json").status_code == 200
    user.refresh_from_db()
    assert user.email_verified
    assert api.post("/api/auth/confirm-email/", {"token": token}, format="json").status_code == 400  # reuse

    other = make_candidate(verified=False)
    send_confirmation(other)
    token = _token_from_mail()
    AccountToken.objects.filter(user=other).update(expires_at=timezone.now() - timedelta(minutes=1))
    assert api.post("/api/auth/confirm-email/", {"token": token}, format="json").status_code == 400


def test_tokens_are_stored_hashed(make_candidate):
    from apps.accounts.services import send_confirmation

    user = make_candidate(verified=False)
    send_confirmation(user)
    raw = _token_from_mail()
    assert not AccountToken.objects.filter(token_hash=raw).exists()
    assert AccountToken.objects.filter(token_hash=AccountToken.hash(raw)).exists()


def test_resend_confirmation_invalidates_previous_link(api, make_candidate, client_for):
    user = make_candidate(verified=False)
    client = client_for(user)
    client.post("/api/auth/resend-confirmation/")
    first = _token_from_mail()
    client.post("/api/auth/resend-confirmation/")
    second = _token_from_mail()
    assert api.post("/api/auth/confirm-email/", {"token": first}, format="json").status_code == 400
    assert api.post("/api/auth/confirm-email/", {"token": second}, format="json").status_code == 200


def test_password_reset_is_generic_and_works(api, make_candidate):
    user = make_candidate()
    unknown = api.post("/api/auth/password-reset/", {"email": "naoexiste@test.local"}, format="json")
    known = api.post("/api/auth/password-reset/", {"email": user.email}, format="json")
    assert unknown.status_code == known.status_code == 200
    assert unknown.data == known.data  # does not reveal whether the e-mail exists
    assert len(mail.outbox) == 1
    token = _token_from_mail()
    r = api.post("/api/auth/password-reset/confirm/", {"token": token, "password": "Nova-senha-456"}, format="json")
    assert r.status_code == 200
    assert api.post("/api/auth/login/", {"email": user.email, "password": "Nova-senha-456"}, format="json").status_code == 200
    assert api.post("/api/auth/password-reset/confirm/", {"token": token, "password": "Outra-senha-789"}, format="json").status_code == 400


def test_login_rate_limit(api, make_candidate):
    user = make_candidate()
    codes = [api.post("/api/auth/login/", {"email": user.email, "password": "x"}, format="json").status_code for _ in range(11)]
    assert codes[-1] == 429


def test_role_permissions(make_candidate, make_company, client_for):
    cand, comp = client_for(make_candidate()), client_for(make_company())
    assert cand.get("/api/recruiter/jobs/").status_code == 403
    assert comp.get("/api/applications/").status_code == 403
    assert cand.get("/api/admin/stats/").status_code == 403
    assert comp.get("/api/admin/stats/").status_code == 403


def test_anonymous_is_rejected(api):
    assert api.get("/api/feed/").status_code == 403
    assert api.get("/api/jobs/").status_code == 200  # public job search


def test_password_is_hashed(make_candidate):
    user = make_candidate()
    assert user.password.startswith("md5$") or user.password.startswith("pbkdf2_")
    assert "Senha-forte-123" not in user.password


def test_delete_account_removes_data(make_candidate, client_for):
    user = make_candidate()
    client = client_for(user)
    assert client.post("/api/auth/delete-account/", {"password": "errada"}, format="json").status_code == 400
    assert client.post("/api/auth/delete-account/", {"password": "Senha-forte-123"}, format="json").status_code == 204
    assert not User.objects.filter(pk=user.pk).exists()
