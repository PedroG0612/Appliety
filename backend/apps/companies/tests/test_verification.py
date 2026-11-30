from unittest import mock

import pytest
import requests

from apps.companies import verification as v
from apps.companies.models import CnpjLookup, CompanyVerification

pytestmark = pytest.mark.django_db

API_DATA = {
    "cnpj": "11222333000181", "razao_social": "EMPRESA TESTE LTDA", "nome_fantasia": "EMPRESA TESTE",
    "descricao_situacao_cadastral": "ATIVA", "municipio": "SAO PAULO", "uf": "SP", "cnae_fiscal_descricao": "Desenvolvimento de software",
    "qsa": [{"nome_socio": "MARIA DA SILVA", "qualificacao_socio": "Sócio-Administrador"}],
}


def _response(status, payload=None):
    r = mock.Mock()
    r.status_code, r.ok = status, 200 <= status < 300
    r.json.return_value = payload or {}
    return r


def test_cnpj_normalization_and_check_digits():
    assert v.normalize_cnpj("11.222.333/0001-81") == "11222333000181"
    assert v.validate_cnpj("11222333000181")
    assert not v.validate_cnpj("11222333000182")
    assert not v.validate_cnpj("11111111111111")
    assert not v.validate_cnpj("123")


@mock.patch("apps.companies.verification.requests.get")
def test_lookup_success_is_cached(get):
    get.return_value = _response(200, API_DATA)
    first = v.lookup_cnpj("11222333000181")
    second = v.lookup_cnpj("11222333000181")
    assert first.status == second.status == "OK"
    assert first.data["razao_social"] == "EMPRESA TESTE LTDA"
    assert get.call_count == 1  # second call served from the cache
    assert CnpjLookup.objects.filter(cnpj="11222333000181", found=True).exists()


@mock.patch("apps.companies.verification.requests.get")
def test_lookup_failures(get):
    get.return_value = _response(404)
    assert v.lookup_cnpj("11222333000181").status == "NOT_FOUND"
    get.side_effect = requests.Timeout()
    assert v.lookup_cnpj("45723174000110").status == "UNAVAILABLE"
    get.side_effect = None
    get.return_value = _response(500)
    assert v.lookup_cnpj("19131243000197").status == "UNAVAILABLE"
    assert v.lookup_cnpj("00000000000000").status == "INVALID"


def test_qsa_match_requires_first_and_last_name():
    qsa = [{"nome": "MARIA DA SILVA SANTOS", "qualificacao": "Sócia"}]
    assert v.person_in_qsa("Maria Santos", qsa)["matched"]
    assert not v.person_in_qsa("Maria", qsa)["matched"]
    assert not v.person_in_qsa("João Santos", qsa)["matched"]


@mock.patch("apps.companies.verification.lookup_cnpj")
def test_consistent_data_and_qsa_match_never_auto_approves(lookup, make_company):
    user = make_company(name="Empresa Teste")
    company = user.company_profile
    company.legal_name, company.city, company.state = "Empresa Teste Ltda", "São Paulo", "SP"
    company.save()
    lookup.return_value = v.LookupResult("OK", v.summarize(API_DATA))
    result = v.start_verification(company.pk)
    company.refresh_from_db()
    assert result.qsa_evidence["matched"] is True
    assert company.verification_status == "EM_ANALISE"  # sent to a human, NOT approved
    assert not company.is_verified
    assert result.reviews.filter(action="CONSULTA_AUTOMATICA").exists()


@mock.patch("apps.companies.verification.lookup_cnpj")
def test_inconclusive_and_not_found(lookup, make_company):
    company = make_company().company_profile
    lookup.return_value = v.LookupResult("OK", v.summarize({**API_DATA, "razao_social": "OUTRA COISA SA", "qsa": []}))
    v.start_verification(company.pk)
    company.refresh_from_db()
    assert company.verification_status == "PENDENTE"
    assert "revisão manual" in company.verification.automated_summary

    other = make_company().company_profile
    lookup.return_value = v.LookupResult("NOT_FOUND")
    v.start_verification(other.pk)
    other.refresh_from_db()
    assert other.verification_status == "NECESSITA_DOCUMENTOS"


def test_document_upload_sends_case_to_review(make_company, client_for, pdf_file):
    user = make_company(status="NECESSITA_DOCUMENTOS")
    client = client_for(user)
    r = client.post("/api/companies/me/verification/documents/", {"kind": "CARTAO_CNPJ", "file": pdf_file()}, format="multipart")
    assert r.status_code == 201
    assert r.data["status"] == "EM_ANALISE"
    bad = client.post("/api/companies/me/verification/documents/", {"kind": "CARTAO_CNPJ", "file": _fake_exe()}, format="multipart")
    assert bad.status_code == 400  # file signature validated, not the name


def _fake_exe():
    import io

    f = io.BytesIO(b"MZ\x90\x00 not a pdf")
    f.name = "documento.pdf"
    return f


def test_private_document_access_is_restricted(make_company, make_candidate, make_admin, client_for, pdf_file):
    owner = make_company()
    client_for(owner).post("/api/companies/me/verification/documents/", {"kind": "CARTAO_CNPJ", "file": pdf_file()}, format="multipart")
    doc = CompanyVerification.objects.get(company__user=owner).documents.get()
    url = f"/api/verification-documents/{doc.id}/url/"
    assert client_for(owner).get(url).status_code == 200
    assert client_for(make_admin()).get(url).status_code == 200
    assert client_for(make_company()).get(url).status_code == 403
    assert client_for(make_candidate()).get(url).status_code == 403


def test_admin_decisions_require_reason_and_are_logged(make_company, make_admin, client_for):
    company = make_company(status="EM_ANALISE").company_profile
    admin = make_admin()
    client = client_for(admin)
    url = f"/api/admin/verifications/{company.verification.id}/decide/"
    assert client.post(url, {"action": "approve", "reason": ""}, format="json").status_code == 400
    assert client.post(url, {"action": "request_documents", "reason": "Envie o contrato social"}, format="json").status_code == 200
    r = client.post(url, {"action": "approve", "reason": "Documentos conferidos"}, format="json")
    assert r.status_code == 200 and r.data["status"] == "APROVADA"
    review = company.verification.reviews.filter(action="APROVOU").get()
    assert review.actor == admin and review.reason == "Documentos conferidos" and review.created_at
    company.refresh_from_db()
    assert company.is_verified and company.verified_at
    assert company.user.notifications.filter(type="VERIFICATION").exists()
    reject = client.post(url, {"action": "reject", "reason": "Fraude"}, format="json")
    assert reject.status_code == 200 and reject.data["status"] == "REJEITADA"


def test_official_fields_locked_after_verification(make_company, client_for):
    user = make_company(status="APROVADA")
    client = client_for(user)
    assert client.patch("/api/companies/me/", {"legal_name": "Outra Razão"}, format="json").status_code == 400
    assert client.patch("/api/companies/me/", {"description": "Nova descrição"}, format="json").status_code == 200


def test_company_sees_team_not_admin_email(make_company, make_admin, client_for):
    company = make_company(status="EM_ANALISE").company_profile
    admin = make_admin()
    client_for(admin).post(f"/api/admin/verifications/{company.verification.id}/decide/", {"action": "approve", "reason": "OK"}, format="json")
    data = client_for(company.user).get("/api/companies/me/verification/").data
    assert all(r["actor_email"] != admin.email for r in data["reviews"])
