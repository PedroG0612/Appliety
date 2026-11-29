import io
import itertools

import pytest
from django.core.cache import cache
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.companies.models import CompanyProfile, CompanyVerification
from apps.core.storage import MemoryStorage
from apps.profiles.models import CandidateProfile

_seq = itertools.count(1)

@pytest.fixture(autouse=True)
def _isolation(monkeypatch):
    cache.clear()  # reset rate-limit counters between tests
    MemoryStorage.objects.clear()
    # Tests run inside a rolled-back transaction; run on_commit callbacks (emails,
    # verification, storage cleanup) immediately so their effects can be asserted.
    monkeypatch.setattr("django.db.transaction.on_commit", lambda func, using=None, robust=False: func())
    yield


@pytest.fixture
def api():
    return APIClient()


def _client_for(user):
    client = APIClient()
    client.force_authenticate(user)
    return client


@pytest.fixture
def make_candidate(db):
    def factory(name="Candidata Teste", verified=True, **profile):
        n = next(_seq)
        user = User.objects.create_user(f"cand{n}@test.local", "Senha-forte-123", role=User.Role.CANDIDATE, email_verified=verified)
        CandidateProfile.objects.create(user=user, full_name=name, **profile)
        return user
    return factory


@pytest.fixture
def make_company(db):
    def factory(name="Empresa Teste", verified_email=True, status="PENDENTE"):
        n = next(_seq)
        user = User.objects.create_user(f"empresa{n}@test.local", "Senha-forte-123", role=User.Role.COMPANY, email_verified=verified_email)
        company = CompanyProfile.objects.create(
            user=user, name=name, legal_name=f"{name} Ltda", cnpj=_unique_cnpj(n),
            representative_name="Maria da Silva", verification_status=status,
        )
        CompanyVerification.objects.create(company=company, status=status)
        return user
    return factory


def _unique_cnpj(n: int) -> str:
    from apps.companies.verification import validate_cnpj

    base = f"{10000000 + n:08d}0001"
    for d1 in range(10):
        for d2 in range(10):
            cnpj = f"{base}{d1}{d2}"
            if validate_cnpj(cnpj):
                return cnpj
    raise AssertionError("no valid cnpj")


@pytest.fixture
def make_admin(db):
    def factory():
        n = next(_seq)
        return User.objects.create_superuser(f"admin{n}@test.local", "Senha-forte-123")
    return factory


@pytest.fixture
def client_for():
    return _client_for


@pytest.fixture
def png_file():
    def factory(name="foto.png", size=(800, 600)):
        buf = io.BytesIO()
        Image.new("RGB", size, (0, 82, 220)).save(buf, format="PNG")
        buf.seek(0)
        buf.name = name
        return buf
    return factory


@pytest.fixture
def pdf_file():
    def factory(name="curriculo.pdf"):
        buf = io.BytesIO(b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")
        buf.name = name
        return buf
    return factory
