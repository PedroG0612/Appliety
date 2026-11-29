"""Integration tests: embeddings (real model), persistence, automatic invalidation, endpoints, privacy."""
import pytest

from apps.core.skills import resolve_skill
from apps.jobs.models import Job, JobSkill
from apps.matching import embeddings, engine, features
from apps.matching.models import MatchingTask, MatchResult
from apps.profiles.models import CandidateProfile, CandidateSkill, Experience

pytestmark = pytest.mark.django_db


def _job(company_user, title="Desenvolvedor(a) back-end Python", skills=("Python", "Django"), **kw):
    job = Job.objects.create(
        company=company_user.company_profile, title=title, category="DESENVOLVIMENTO", seniority=kw.pop("seniority", "PLENO"),
        employment_type="CLT", work_arrangement="REMOTO", status="PUBLICADA",
        description=kw.pop("description", "Desenvolvimento de APIs REST em Python e Django para nossa plataforma."),
        responsibilities=kw.pop("responsibilities", "Criar e manter APIs REST, modelar banco de dados PostgreSQL e escrever testes."), **kw)
    for name in skills:
        JobSkill.objects.create(job=job, skill=resolve_skill(name), is_required=True)
    return job


def _skills(profile, *names):
    for n in names:
        CandidateSkill.objects.create(profile=profile, skill=resolve_skill(n), level="AVANCADO")


def test_semantic_similarity_prefers_related_text():
    a, b, c = embeddings.encode([
        "Desenvolvi APIs REST em Python com Django e PostgreSQL",
        "Criação e manutenção de serviços web back-end em Python",
        "Atendimento a clientes em loja de roupas e organização de estoque",
    ])
    assert embeddings.cosine(a, b) > embeddings.cosine(a, c) + 0.15


def test_semantic_model_handles_portuguese_paraphrase():
    a, b = embeddings.encode(["Gerenciei uma equipe de vendas", "Liderei um time comercial"])
    assert embeddings.cosine(a, b) > 0.5


def test_profile_change_enqueues_and_queue_persists_results(make_candidate, make_company):
    company = make_company()
    job = _job(company)
    cand = make_candidate()
    profile = cand.candidate_profile
    _skills(profile, "Python", "Django")
    assert MatchingTask.objects.filter(kind="CANDIDATE", object_id=profile.id).exists()
    engine.process_queue()
    result = MatchResult.objects.get(candidate=profile, job=job)
    assert result.score > 0.5 and result.breakdown["dimensions"] and result.summary
    assert not MatchingTask.objects.exists()


def test_job_edit_updates_recommendations(make_candidate, make_company):
    company = make_company()
    job = _job(company)
    profile = make_candidate().candidate_profile
    _skills(profile, "Python", "Django")
    engine.process_queue()
    before = MatchResult.objects.get(candidate=profile, job=job).score
    JobSkill.objects.filter(job=job).delete()
    JobSkill.objects.create(job=job, skill=resolve_skill("Java"), is_required=True)
    assert MatchingTask.objects.filter(kind="JOB", object_id=job.id).exists()
    engine.process_queue()
    after = MatchResult.objects.get(candidate=profile, job=job).score
    assert after < before


def test_closing_a_job_removes_its_results(make_candidate, make_company):
    job = _job(make_company())
    profile = make_candidate().candidate_profile
    _skills(profile, "Python")
    engine.process_queue()
    assert MatchResult.objects.filter(job=job).exists()
    job.status = Job.Status.CLOSED
    job.save()
    assert not MatchResult.objects.filter(job=job).exists()


def test_candidate_recommendations_endpoint(make_candidate, make_company, client_for):
    company = make_company()
    good = _job(company)
    bad = _job(company, title="Analista contábil", skills=("Contabilidade",), description="Rotinas contábeis e fiscais da empresa.",
               responsibilities="Conciliações contábeis, apuração de impostos e fechamento mensal.")
    cand = make_candidate()
    profile = cand.candidate_profile
    _skills(profile, "Python", "Django")
    Experience.objects.create(profile=profile, title="Desenvolvedor Python", company_name="X", start_date="2020-01-01", is_current=True,
                              description="Desenvolvi APIs REST em Django com PostgreSQL e testes automatizados.")
    engine.process_queue()
    r = client_for(cand).get("/api/recommendations/jobs/")
    ids = [j["id"] for j in r.data["results"]]
    assert r.status_code == 200 and ids and ids[0] == good.id
    assert bad.id not in ids[:1]
    first = r.data["results"][0]["match"]
    assert first["breakdown"]["dimensions"] and first["summary"]


def test_company_recommendations_respect_privacy_and_ownership(make_candidate, make_company, client_for):
    company = make_company()
    job = _job(company)
    visible, opted_out, private = (make_candidate(name=n).candidate_profile for n in ("Visível", "Optou sair", "Privado"))
    for p in (visible, opted_out, private):
        _skills(p, "Python", "Django")
        Experience.objects.create(profile=p, title="Desenvolvedor Python", company_name="X", start_date="2019-01-01", is_current=True,
                                  description="APIs REST em Django com PostgreSQL.")
        CandidateProfile.objects.filter(pk=p.pk).update(preferred_work_arrangements=["REMOTO"])
    CandidateProfile.objects.filter(pk=opted_out.pk).update(open_to_recommendations=False)
    CandidateProfile.objects.filter(pk=private.pk).update(visibility="PRIVADO")
    engine.process_queue()
    r = client_for(company).get(f"/api/recommendations/jobs/{job.id}/candidates/")
    names = [x["candidate"]["full_name"] for x in r.data["results"]]
    assert "Visível" in names and "Optou sair" not in names and "Privado" not in names
    assert client_for(make_company()).get(f"/api/recommendations/jobs/{job.id}/candidates/").status_code == 404


def test_protected_attributes_are_not_used(make_candidate):
    """The matching input never contains the candidate's name or personal identifiers."""
    profile = make_candidate(name="Fulana Sobrenomeúnico").candidate_profile
    profile.headline = "Desenvolvedora"
    profile.save()
    texts = " ".join(features.candidate_texts(features.candidate_queryset().get(pk=profile.pk)).values())
    assert "Sobrenomeúnico" not in texts and profile.user.email not in texts
    model_fields = {f.name for f in CandidateProfile._meta.get_fields()}
    for protected in ("gender", "race", "religion", "disability", "birth_date", "age", "ethnicity", "marital_status"):
        assert protected not in model_fields


def test_identical_professional_profiles_get_identical_scores(make_candidate, make_company):
    """Fairness check: only professional data matters (different names/emails, same profile)."""
    job = _job(make_company())
    a, b = make_candidate(name="Maria Oliveira").candidate_profile, make_candidate(name="José Pereira").candidate_profile
    for p in (a, b):
        _skills(p, "Python", "Django")
    engine.process_queue()
    assert MatchResult.objects.get(candidate=a, job=job).score == pytest.approx(MatchResult.objects.get(candidate=b, job=job).score)


def test_scores_are_not_recomputed_on_page_load(make_candidate, make_company, client_for, django_assert_max_num_queries):
    company = make_company()
    _job(company)
    cand = make_candidate()
    _skills(cand.candidate_profile, "Python")
    engine.process_queue()
    with django_assert_max_num_queries(12):
        client_for(cand).get("/api/recommendations/jobs/")
    assert not MatchingTask.objects.exists()


def test_change_during_computation_is_not_lost(make_candidate, monkeypatch):
    """A profile edit that arrives while its recommendations are being computed must be re-queued."""
    profile = make_candidate().candidate_profile
    original = engine.recompute_candidate
    calls = []

    def slow_recompute(candidate_id, notify_new=True):
        if not calls:  # simulate the user saving again mid-computation
            engine.enqueue(MatchingTask.Kind.CANDIDATE, candidate_id, "edição concorrente")
        calls.append(candidate_id)
        return original(candidate_id, notify_new)

    monkeypatch.setattr(engine, "recompute_candidate", slow_recompute)
    engine.process_queue(limit=1)
    assert MatchingTask.objects.filter(kind="CANDIDATE", object_id=profile.id).exists()
    engine.process_queue()
    assert calls == [profile.id, profile.id] and not MatchingTask.objects.exists()
