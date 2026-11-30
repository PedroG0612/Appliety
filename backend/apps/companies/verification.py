"""Company verification with BrasilAPI.

The automated check only gathers evidence. It NEVER approves a company: approval
is always a human decision recorded in VerificationReview with admin, time and reason.
A name match in the QSA is treated as preliminary evidence, not as proof of authority.
"""
from __future__ import annotations

import logging
import re
from datetime import timedelta
from difflib import SequenceMatcher

import requests
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.core.models import normalize_text

from .models import CnpjLookup, CompanyProfile, CompanyVerification, VerificationReview, VerificationStatus

logger = logging.getLogger("appliety")

LEGAL_SUFFIXES = {"ltda", "s/a", "sa", "s.a", "s.a.", "me", "epp", "eireli", "mei", "limitada", "cia", "e", "de", "da", "do", "dos", "das"}


# -- CNPJ ----------------------------------------------------------------------
def normalize_cnpj(value: str) -> str:
    return re.sub(r"\D", "", value or "")


def validate_cnpj(cnpj: str) -> bool:
    """Checks length and both check digits (rejects repeated-digit sequences)."""
    if len(cnpj) != 14 or cnpj == cnpj[0] * 14:
        return False

    def digit(base: str, weights: list[int]) -> str:
        total = sum(int(n) * w for n, w in zip(base, weights))
        rest = total % 11
        return "0" if rest < 2 else str(11 - rest)

    w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    w2 = [6] + w1
    d1 = digit(cnpj[:12], w1)
    d2 = digit(cnpj[:12] + d1, w2)
    return cnpj[-2:] == d1 + d2


def format_cnpj(cnpj: str) -> str:
    c = normalize_cnpj(cnpj)
    return f"{c[:2]}.{c[2:5]}.{c[5:8]}/{c[8:12]}-{c[12:]}" if len(c) == 14 else cnpj


# -- BrasilAPI -----------------------------------------------------------------
class LookupResult:
    def __init__(self, status: str, data: dict | None = None):
        self.status = status  # OK | NOT_FOUND | UNAVAILABLE | INVALID
        self.data = data or {}


def lookup_cnpj(cnpj: str, use_cache: bool = True) -> LookupResult:
    cnpj = normalize_cnpj(cnpj)
    if not validate_cnpj(cnpj):
        return LookupResult("INVALID")
    if use_cache:
        cached = CnpjLookup.objects.filter(
            cnpj=cnpj, fetched_at__gte=timezone.now() - timedelta(hours=settings.BRASILAPI_CACHE_HOURS)
        ).first()
        if cached:
            return LookupResult("OK" if cached.found else "NOT_FOUND", cached.data)
    url = f"{settings.BRASILAPI_BASE_URL}/cnpj/v1/{cnpj}"
    try:
        response = requests.get(url, timeout=settings.BRASILAPI_TIMEOUT_SECONDS, headers={"User-Agent": "Appliety/1.0"})
    except requests.RequestException as exc:
        logger.warning("BrasilAPI indisponível: %s", type(exc).__name__)
        return LookupResult("UNAVAILABLE")
    if response.status_code == 404:
        CnpjLookup.objects.update_or_create(cnpj=cnpj, defaults={"found": False, "data": {}, "fetched_at": timezone.now()})
        return LookupResult("NOT_FOUND")
    if response.status_code == 400:
        return LookupResult("INVALID")
    if not response.ok:
        logger.warning("BrasilAPI respondeu HTTP %s", response.status_code)
        return LookupResult("UNAVAILABLE")
    try:
        data = summarize(response.json())
    except ValueError:
        return LookupResult("UNAVAILABLE")
    CnpjLookup.objects.update_or_create(cnpj=cnpj, defaults={"found": True, "data": data, "fetched_at": timezone.now()})
    return LookupResult("OK", data)


def summarize(raw: dict) -> dict:
    """Keep only the fields needed for verification (data minimisation)."""
    qsa = [
        {"nome": s.get("nome_socio", ""), "qualificacao": s.get("qualificacao_socio", "")}
        for s in (raw.get("qsa") or []) if s.get("nome_socio")
    ]
    return {
        "cnpj": normalize_cnpj(str(raw.get("cnpj", ""))),
        "razao_social": raw.get("razao_social") or "",
        "nome_fantasia": raw.get("nome_fantasia") or "",
        "situacao_cadastral": raw.get("descricao_situacao_cadastral") or "",
        "data_inicio_atividade": raw.get("data_inicio_atividade") or "",
        "municipio": raw.get("municipio") or "",
        "uf": raw.get("uf") or "",
        "cnae_fiscal_descricao": raw.get("cnae_fiscal_descricao") or "",
        "porte": raw.get("porte") or raw.get("descricao_porte") or "",
        "natureza_juridica": raw.get("natureza_juridica") or "",
        "qsa": qsa,
    }


# -- comparison ------------------------------------------------------------------
def _tokens(value: str) -> list[str]:
    return [t for t in normalize_text(value).replace(".", " ").split() if t not in LEGAL_SUFFIXES]


def name_similarity(a: str, b: str) -> float:
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb:
        return 0.0
    ratio = SequenceMatcher(None, " ".join(ta), " ".join(tb)).ratio()
    overlap = len(set(ta) & set(tb)) / max(len(set(ta)), len(set(tb)))
    return round(max(ratio, overlap), 3)


def person_in_qsa(name: str, qsa: list[dict]) -> dict:
    """Preliminary evidence only. Requires first and last name to match one partner."""
    target = _tokens(name)
    best = {"matched": False, "partner": None, "qualificacao": None, "similarity": 0.0}
    if len(target) < 2:
        return best
    for partner in qsa:
        p_tokens = _tokens(partner["nome"])
        if not p_tokens:
            continue
        sim = name_similarity(name, partner["nome"])
        first_last = target[0] == p_tokens[0] and target[-1] == p_tokens[-1]
        if sim > best["similarity"]:
            best.update(similarity=sim, partner=partner["nome"], qualificacao=partner["qualificacao"])
        if first_last and sim >= 0.6:
            best.update(matched=True, partner=partner["nome"], qualificacao=partner["qualificacao"], similarity=sim)
            break
    return best


def compare(company: CompanyProfile, data: dict) -> dict:
    legal = name_similarity(company.legal_name, data.get("razao_social", ""))
    trade = name_similarity(company.trade_name, data.get("nome_fantasia", "")) if company.trade_name and data.get("nome_fantasia") else None
    city_ok = None
    if company.city and data.get("municipio"):
        city_ok = normalize_text(company.city) == normalize_text(data["municipio"])
    state_ok = None
    if company.state and data.get("uf"):
        state_ok = company.state.upper() == data["uf"].upper()
    return {
        "razao_social": {"informado": company.legal_name, "oficial": data.get("razao_social"), "similaridade": legal, "confere": legal >= 0.8},
        "nome_fantasia": {"informado": company.trade_name, "oficial": data.get("nome_fantasia"), "similaridade": trade,
                          "confere": None if trade is None else trade >= 0.7},
        "municipio": {"informado": company.city, "oficial": data.get("municipio"), "confere": city_ok},
        "uf": {"informado": company.state, "oficial": data.get("uf"), "confere": state_ok},
        "situacao_ativa": (data.get("situacao_cadastral") or "").upper() == "ATIVA",
    }


# -- workflow ------------------------------------------------------------------
def _log(verification, action, actor=None, from_status="", to_status="", reason=""):
    VerificationReview.objects.create(
        verification=verification, actor=actor, action=action, from_status=from_status, to_status=to_status, reason=reason
    )


def _set_status(verification: CompanyVerification, status: str) -> None:
    company = verification.company
    verification.status = status
    company.verification_status = status
    company.verified_at = timezone.now() if status == VerificationStatus.APPROVED else None
    verification.save()
    company.save(update_fields=["verification_status", "verified_at", "updated_at"])


def start_verification(company_id: int) -> CompanyVerification:
    """Run the automated check and submit the case for administrative review."""
    company = CompanyProfile.objects.get(pk=company_id)
    verification, _ = CompanyVerification.objects.get_or_create(company=company)
    if verification.status == VerificationStatus.APPROVED:
        return verification
    result = lookup_cnpj(company.cnpj)
    previous = verification.status
    concerns: list[str] = []
    verification.api_status = {"OK": "OK", "NOT_FOUND": "NOT_FOUND"}.get(result.status, "UNAVAILABLE")
    verification.checked_at = timezone.now()

    if result.status == "OK":
        data = result.data
        verification.api_data = data
        verification.comparison = compare(company, data)
        verification.qsa_evidence = person_in_qsa(company.representative_name, data.get("qsa", []))
        c = verification.comparison
        if not c["situacao_ativa"]:
            concerns.append(f"Situação cadastral: {data.get('situacao_cadastral') or 'não informada'}")
        if not c["razao_social"]["confere"]:
            concerns.append("Razão social informada difere da oficial")
        if c["uf"]["confere"] is False or c["municipio"]["confere"] is False:
            concerns.append("Localização informada difere do cadastro oficial")
        if not data.get("qsa"):
            concerns.append("QSA não disponível na consulta")
        elif not verification.qsa_evidence["matched"]:
            concerns.append("Representante não encontrado no QSA (pode ser procurador ou funcionário)")
        if concerns:
            new_status = VerificationStatus.PENDING
            verification.automated_summary = "Consulta concluída com pontos para revisão manual: " + "; ".join(concerns) + "."
        else:
            new_status = VerificationStatus.IN_REVIEW
            verification.automated_summary = (
                "Dados oficiais conferem com o cadastro e o nome do representante aparece no QSA. "
                "Isso é evidência preliminar — a aprovação depende de análise do administrador."
            )
    elif result.status == "NOT_FOUND":
        new_status = VerificationStatus.NEEDS_DOCUMENTS
        verification.automated_summary = "CNPJ não encontrado na BrasilAPI. Envie o cartão CNPJ ou contrato social."
        verification.requested_documents_note = "Cartão CNPJ ou contrato social que comprove a existência da empresa."
    else:
        new_status = VerificationStatus.PENDING
        verification.automated_summary = "BrasilAPI indisponível no momento. A verificação continua pendente e será refeita."

    verification.submitted_at = verification.submitted_at or timezone.now()
    with transaction.atomic():
        _set_status(verification, new_status)
        _log(verification, VerificationReview.Action.AUTO_CHECK, None, previous, new_status, verification.automated_summary)
    return verification


@transaction.atomic
def admin_decide(verification: CompanyVerification, admin, action: str, reason: str) -> CompanyVerification:
    from apps.core.exceptions import ServiceError
    from apps.notifications.models import Notification
    from apps.notifications.services import notify

    reason = (reason or "").strip()
    if not reason:
        raise ServiceError("Informe o motivo da decisão.")
    transitions = {
        "approve": (VerificationStatus.APPROVED, VerificationReview.Action.APPROVE, "Empresa verificada"),
        "reject": (VerificationStatus.REJECTED, VerificationReview.Action.REJECT, "Verificação rejeitada"),
        "request_documents": (VerificationStatus.NEEDS_DOCUMENTS, VerificationReview.Action.REQUEST_DOCUMENTS, "Documentos solicitados"),
        "start_review": (VerificationStatus.IN_REVIEW, VerificationReview.Action.START_REVIEW, "Verificação em análise"),
    }
    if action not in transitions:
        raise ServiceError("Ação inválida.")
    new_status, log_action, title = transitions[action]
    previous = verification.status
    if previous == new_status:
        raise ServiceError("A verificação já está neste status.")
    if action == "request_documents":
        verification.requested_documents_note = reason
    _set_status(verification, new_status)
    _log(verification, log_action, admin, previous, new_status, reason)
    notify(verification.company.user, Notification.Type.VERIFICATION, title, reason, "/empresa/verificacao", actor=None)
    return verification


@transaction.atomic
def document_uploaded(verification: CompanyVerification, user, doc_name: str) -> None:
    previous = verification.status
    _log(verification, VerificationReview.Action.DOCUMENT_UPLOADED, user, previous, previous, doc_name)
    if previous in (VerificationStatus.NEEDS_DOCUMENTS, VerificationStatus.PENDING, VerificationStatus.REJECTED):
        verification.submitted_at = timezone.now()
        _set_status(verification, VerificationStatus.IN_REVIEW)
        _log(verification, VerificationReview.Action.SUBMITTED, user, previous, VerificationStatus.IN_REVIEW, "Documentos enviados para análise")
