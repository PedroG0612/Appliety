import pytest

from apps.jobs.models import Application, Job

pytestmark = pytest.mark.django_db

JOB = {
    "title": "Desenvolvedor(a) front-end", "description": "Construa interfaces modernas para nosso produto de e-commerce.",
    "responsibilities": "Criar componentes React", "category": "DESENVOLVIMENTO", "seniority": "JUNIOR", "employment_type": "CLT",
    "work_arrangement": "REMOTO", "skills": [{"name": "React", "is_required": True}, {"name": "TypeScript", "is_required": False}],
}


def _create(client, **overrides):
    return client.post("/api/recruiter/jobs/", {**JOB, **overrides}, format="json")


def test_create_edit_publish_job(make_company, client_for):
    client = client_for(make_company())
    r = _create(client)
    assert r.status_code == 201 and r.data["status"] == "RASCUNHO"
    jid = r.data["id"]
    edit = client.patch(f"/api/recruiter/jobs/{jid}/", {"title": "Front-end React", "salary_min": 5000, "salary_max": 4000}, format="json")
    assert edit.status_code == 400  # max < min
    edit = client.patch(f"/api/recruiter/jobs/{jid}/", {"title": "Front-end React"}, format="json")
    assert edit.data["title"] == "Front-end React"
    pub = client.post(f"/api/recruiter/jobs/{jid}/publish/")
    assert pub.status_code == 200 and pub.data["status"] == "PUBLICADA" and pub.data["published_at"]


def test_onsite_job_requires_city(make_company, client_for):
    r = _create(client_for(make_company()), work_arrangement="PRESENCIAL")
    assert r.status_code == 400 and "city" in r.data["errors"]


def test_publish_rules(make_company, client_for):
    rejected = client_for(make_company(status="REJEITADA"))
    jid = _create(rejected).data["id"]
    assert rejected.post(f"/api/recruiter/jobs/{jid}/publish/").status_code == 403
    unconfirmed = client_for(make_company(verified_email=False))
    jid = _create(unconfirmed).data["id"]
    assert unconfirmed.post(f"/api/recruiter/jobs/{jid}/publish/").status_code == 403


def test_company_cannot_touch_other_company_jobs(make_company, client_for):
    owner, other = client_for(make_company()), client_for(make_company())
    jid = _create(owner, publish=True).data["id"]
    assert other.patch(f"/api/recruiter/jobs/{jid}/", {"title": "Hack"}, format="json").status_code == 404
    assert other.post(f"/api/recruiter/jobs/{jid}/close/").status_code == 404


def test_search_and_filters(make_company, client_for, api):
    client = client_for(make_company())
    _create(client, publish=True)
    _create(client, publish=True, title="Analista de dados", work_arrangement="HIBRIDO", city="Curitiba", state="PR",
            responsibilities="Construir dashboards e consultas", description="Apoie clientes com indicadores e dashboards de vendas.",
            category="DADOS", seniority="PLENO", skills=[{"name": "SQL", "is_required": True}])
    _create(client, title="Rascunho invisível")
    assert api.get("/api/jobs/").data["count"] == 2  # drafts never listed
    assert api.get("/api/jobs/", {"q": "dados"}).data["count"] == 1
    assert api.get("/api/jobs/", {"q": "React"}).data["count"] == 1  # by skill
    assert api.get("/api/jobs/", {"work_arrangement": "HIBRIDO"}).data["count"] == 1
    assert api.get("/api/jobs/", {"seniority": ["JUNIOR", "PLENO"]}).data["count"] == 2
    assert api.get("/api/jobs/", {"location": "curitiba"}).data["count"] == 1
    assert api.get("/api/jobs/", {"category": "DADOS"}).data["count"] == 1
    assert api.get("/api/jobs/", {"posted_within": "1"}).data["count"] == 2


def test_salary_range_filter(make_company, client_for, api):
    client = client_for(make_company())
    _create(client, publish=True, title="Faixa baixa", salary_min=2000, salary_max=3000)
    _create(client, publish=True, title="Faixa alta", salary_min=8000, salary_max=12000)
    _create(client, publish=True, title="Sem salário")
    titles = lambda **p: sorted(j["title"] for j in api.get("/api/jobs/", p).data["results"])  # noqa: E731
    assert titles() == ["Faixa alta", "Faixa baixa", "Sem salário"]
    assert titles(salary_min=5000) == ["Faixa alta"]
    assert titles(salary_max=2500) == ["Faixa baixa"]
    assert titles(salary_min=2500, salary_max=9000) == ["Faixa alta", "Faixa baixa"]  # overlapping ranges


def test_apply_and_duplicate_prevention(make_company, make_candidate, client_for):
    company = make_company()
    jid = _create(client_for(company), publish=True).data["id"]
    cand = make_candidate()
    client = client_for(cand)
    r = client.post(f"/api/jobs/{jid}/apply/", {"cover_letter": "Olá"}, format="json")
    assert r.status_code == 201
    dup = client.post(f"/api/jobs/{jid}/apply/", {}, format="json")
    assert dup.status_code == 409 and dup.data["code"] == "duplicate_application"
    assert Application.objects.filter(job_id=jid).count() == 1
    assert company.notifications.filter(type="APPLICATION_RECEIVED").exists()
    detail = client.get(f"/api/jobs/{jid}/").data
    assert detail["has_applied"] is True  # logged-in candidate is never asked to register again


def test_unverified_candidate_cannot_apply(make_company, make_candidate, client_for):
    jid = _create(client_for(make_company()), publish=True).data["id"]
    assert client_for(make_candidate(verified=False)).post(f"/api/jobs/{jid}/apply/").status_code == 403


def test_status_changes_only_by_owning_company(make_company, make_candidate, client_for):
    company, other_company = make_company(), make_company()
    jid = _create(client_for(company), publish=True).data["id"]
    cand = make_candidate()
    client_for(cand).post(f"/api/jobs/{jid}/apply/")
    app = Application.objects.get(job_id=jid)
    url = f"/api/recruiter/applications/{app.id}/"
    assert client_for(cand).patch(url, {"status": "ACEITA"}, format="json").status_code == 403  # candidate can't
    assert client_for(other_company).patch(url, {"status": "ACEITA"}, format="json").status_code == 404
    r = client_for(company).patch(url, {"status": "ENTREVISTA", "note": "Quinta 14h"}, format="json")
    assert r.status_code == 200 and r.data["status"] == "ENTREVISTA"
    assert [h["to_status"] for h in r.data["history"]] == ["ENVIADA", "ENTREVISTA"]
    assert cand.notifications.filter(type="APPLICATION_STATUS").exists()
    assert client_for(company).patch(url, {"status": "RETIRADA"}, format="json").status_code == 400  # company can't withdraw


def test_withdraw_and_final_states(make_company, make_candidate, client_for):
    company = make_company()
    jid = _create(client_for(company), publish=True).data["id"]
    cand = make_candidate()
    client_for(cand).post(f"/api/jobs/{jid}/apply/")
    app = Application.objects.get(job_id=jid)
    assert client_for(cand).post(f"/api/applications/{app.id}/withdraw/").status_code == 200
    assert client_for(company).patch(f"/api/recruiter/applications/{app.id}/", {"status": "ACEITA"}, format="json").status_code == 400


def test_company_only_sees_own_applications(make_company, make_candidate, client_for):
    a, b = make_company(), make_company()
    jid = _create(client_for(a), publish=True).data["id"]
    client_for(make_candidate()).post(f"/api/jobs/{jid}/apply/")
    assert client_for(a).get("/api/recruiter/applications/").data["count"] == 1
    assert client_for(b).get("/api/recruiter/applications/").data["count"] == 0


def test_save_and_unsave(make_company, make_candidate, client_for):
    jid = _create(client_for(make_company()), publish=True).data["id"]
    client = client_for(make_candidate())
    assert client.post(f"/api/jobs/{jid}/save/").data["is_saved"] is True
    assert client.post(f"/api/jobs/{jid}/save/").data["is_saved"] is True  # idempotent
    assert client.get("/api/jobs/saved/").data["count"] == 1
    assert client.delete(f"/api/jobs/{jid}/save/").data["is_saved"] is False
    assert client.get("/api/jobs/saved/").data["count"] == 0


def test_job_list_query_count_is_bounded(make_company, make_candidate, client_for, django_assert_max_num_queries):
    client = client_for(make_company())
    for i in range(8):
        _create(client, publish=True, title=f"Vaga {i}")
    cand_client = client_for(make_candidate())
    with django_assert_max_num_queries(6):  # no N+1 regardless of page size
        cand_client.get("/api/jobs/")
    assert Job.objects.count() == 8


def test_feed_scopes_facets_and_card_fields(make_company, make_candidate, client_for, api):
    company = client_for(make_company())
    remote = _create(company, publish=True).data["id"]
    _create(company, publish=True, title="Analista presencial", work_arrangement="PRESENCIAL", city="Recife", state="PE",
            skills=[{"name": "SQL"}], salary_min=3000, salary_max=9000)
    cand = make_candidate()
    client = client_for(cand)
    data = client.get("/api/jobs/", {"work_arrangement": "REMOTO"}).data
    assert data["count"] == 1
    # facet counts ignore the work-arrangement filter itself, so every option shows its total
    assert data["facets"]["work_arrangement"] == {"REMOTO": 1, "PRESENCIAL": 1}
    card = data["results"][0]
    assert card["skill_names"][0] == "React" and card["excerpt"].startswith("Construa interfaces")
    assert api.get("/api/jobs/", {"location": "remoto"}).data["count"] == 1
    assert api.get("/api/jobs/", {"sort": "salary"}).data["results"][0]["title"] == "Analista presencial"
    client.post(f"/api/jobs/{remote}/save/")
    assert [j["id"] for j in client.get("/api/jobs/", {"scope": "saved"}).data["results"]] == [remote]
    assert client.get("/api/jobs/", {"scope": "recommended"}).data["count"] == 0  # nothing computed for an empty profile
