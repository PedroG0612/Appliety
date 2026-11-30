import pytest

from apps.moderation.models import AdminActionLog, Report
from apps.social.models import Post

pytestmark = pytest.mark.django_db


def test_admin_endpoints_require_admin(make_candidate, make_admin, client_for, api):
    for url in ("/api/admin/stats/", "/api/admin/users/", "/api/admin/verifications/", "/api/admin/reports/", "/api/admin/export/usuarios.pdf"):
        assert api.get(url).status_code == 403
        assert client_for(make_candidate()).get(url).status_code == 403
        assert client_for(make_admin()).get(url).status_code == 200


def test_no_public_admin_registration(api):
    r = api.post("/api/auth/register/candidate/", {"email": "a@test.local", "password": "Senha-forte-123", "full_name": "Admin", "accept_terms": True, "role": "ADMIN"}, format="json")
    assert r.status_code == 201 and r.data["role"] == "CANDIDATE"


def test_suspend_and_reactivate_user(make_candidate, make_admin, client_for):
    admin, user = make_admin(), make_candidate()
    c = client_for(admin)
    assert c.post(f"/api/admin/users/{user.id}/suspend/", {"reason": ""}, format="json").status_code == 400
    assert c.post(f"/api/admin/users/{user.id}/suspend/", {"reason": "Spam"}, format="json").data["is_active"] is False
    assert AdminActionLog.objects.filter(action="user_suspend", target_id=user.id, admin=admin).exists()
    assert c.post(f"/api/admin/users/{user.id}/reactivate/").data["is_active"] is True
    assert c.post(f"/api/admin/users/{admin.id}/suspend/", {"reason": "x"}, format="json").status_code == 400


def test_report_and_moderate_post(make_candidate, make_admin, client_for):
    author, reporter, admin = make_candidate(), make_candidate(), make_admin()
    pid = client_for(author).post("/api/posts/", {"content": "spam spam"}, format="json").data["id"]
    r = client_for(reporter).post("/api/reports/", {"target_type": "POST", "target_id": pid, "reason": "SPAM"}, format="json")
    assert r.status_code == 201
    assert client_for(reporter).post("/api/reports/", {"target_type": "POST", "target_id": pid, "reason": "SPAM"}, format="json").status_code == 409
    report = Report.objects.get()
    assert client_for(admin).post(f"/api/admin/reports/{report.id}/resolve/", {"action": "hide_content", "note": "spam"}, format="json").status_code == 200
    assert Post.objects.get(pk=pid).is_hidden
    assert client_for(reporter).get("/api/feed/").data["results"] == []


def test_remove_job(make_company, make_admin, client_for):
    company = make_company()
    jid = client_for(company).post("/api/recruiter/jobs/", {
        "title": "Vaga suspeita", "description": "Ganhe dinheiro fácil trabalhando de casa agora mesmo!!!", "category": "OUTROS",
        "seniority": "JUNIOR", "employment_type": "PJ", "work_arrangement": "REMOTO", "skills": [{"name": "Vendas"}], "publish": True}, format="json").data["id"]
    c = client_for(make_admin())
    assert c.post(f"/api/admin/jobs/{jid}/remove/", {"reason": "Golpe"}, format="json").data["status"] == "REMOVIDA"
    assert client_for(company).patch(f"/api/recruiter/jobs/{jid}/", {"title": "x"}, format="json").status_code == 400


@pytest.mark.parametrize("dataset", ["usuarios", "empresas", "vagas", "candidaturas", "denuncias", "verificacoes"])
def test_exports(dataset, make_admin, make_candidate, client_for):
    make_candidate()
    c = client_for(make_admin())
    pdf = c.get(f"/api/admin/export/{dataset}.pdf")
    assert pdf.status_code == 200 and pdf["Content-Type"] == "application/pdf" and pdf.content.startswith(b"%PDF")
    xlsx = c.get(f"/api/admin/export/{dataset}.xlsx")
    assert xlsx.status_code == 200 and xlsx.content.startswith(b"PK")  # zip container
    assert c.get(f"/api/admin/export/{dataset}.csv").status_code == 404


def test_matching_weights_configurable(make_admin, client_for):
    c = client_for(make_admin())
    bad = c.put("/api/admin/matching/", {"weights": {"skills": 1}}, format="json")
    assert bad.status_code == 400
    weights = {"skills": 40, "experience": 20, "education": 10, "responsibilities": 10, "preferences": 10, "career": 10}
    r = c.put("/api/admin/matching/", {"weights": weights, "min_score_to_recommend": 0.4}, format="json")
    assert r.status_code == 200 and r.data["weights"]["skills"] == pytest.approx(0.4)


def test_stats(make_admin, make_candidate, client_for):
    make_candidate()
    data = client_for(make_admin()).get("/api/admin/stats/").data
    assert data["users"]["CANDIDATE"] >= 1 and "signups_last_30_days" in data
