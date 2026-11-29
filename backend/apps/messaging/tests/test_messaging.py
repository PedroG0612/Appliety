import pytest

from apps.jobs.models import Application, Job
from apps.profiles.models import CandidateProfile
from apps.social.models import Connection

pytestmark = pytest.mark.django_db


def _connect(a, b):
    Connection.objects.create(requester=a, addressee=b, pair_key=Connection.make_pair_key(a.id, b.id), status="ACEITA")


def test_candidates_need_connection(make_candidate, client_for):
    a, b = make_candidate(), make_candidate()
    assert client_for(a).post("/api/conversations/", {"user_id": b.id, "body": "oi"}, format="json").status_code == 403
    _connect(a, b)
    r = client_for(a).post("/api/conversations/", {"user_id": b.id, "body": "oi"}, format="json")
    assert r.status_code == 201


def test_send_receive_unread_and_read(make_candidate, client_for):
    a, b = make_candidate(), make_candidate()
    _connect(a, b)
    conv = client_for(a).post("/api/conversations/", {"user_id": b.id, "body": "Primeira"}, format="json").data
    client_for(a).post(f"/api/conversations/{conv['id']}/messages/", {"body": "Segunda"}, format="json")
    assert client_for(b).get("/api/notifications/unread-count/").data["messages"] == 1
    assert b.notifications.filter(type="MESSAGE").count() == 1  # one notification per unread streak
    listing = client_for(b).get("/api/conversations/").data["results"][0]
    assert listing["unread_count"] == 2 and listing["last_message"]["body"] == "Segunda"
    msgs = client_for(b).get(f"/api/conversations/{conv['id']}/messages/").data["results"]
    assert [m["body"] for m in msgs] == ["Primeira", "Segunda"]
    assert client_for(b).get("/api/notifications/unread-count/").data["messages"] == 0
    newer = client_for(b).get(f"/api/conversations/{conv['id']}/messages/", {"after": msgs[-1]["id"]}).data["results"]
    assert newer == []


def test_outsider_cannot_read_conversation(make_candidate, client_for):
    a, b, c = make_candidate(), make_candidate(), make_candidate()
    _connect(a, b)
    conv = client_for(a).post("/api/conversations/", {"user_id": b.id, "body": "oi"}, format="json").data
    assert client_for(c).get(f"/api/conversations/{conv['id']}/messages/").status_code == 404


def test_company_candidate_rules(make_candidate, make_company, client_for):
    company, cand = make_company(), make_candidate()
    profile = cand.candidate_profile
    CandidateProfile.objects.filter(pk=profile.pk).update(open_to_recommendations=False)
    assert client_for(company).post("/api/conversations/", {"user_id": cand.id}, format="json").status_code == 403
    assert client_for(cand).post("/api/conversations/", {"user_id": company.id}, format="json").status_code == 403
    job = Job.objects.create(company=company.company_profile, title="Vaga", description="x" * 40, category="DESENVOLVIMENTO",
                             seniority="JUNIOR", employment_type="CLT", work_arrangement="REMOTO", status="PUBLICADA")
    Application.objects.create(job=job, candidate=profile)
    r = client_for(company).post("/api/conversations/", {"user_id": cand.id, "job_id": job.id, "body": "Olá!"}, format="json")
    assert r.status_code == 201 and r.data["job"]["id"] == job.id
    assert client_for(cand).post(f"/api/conversations/{r.data['id']}/messages/", {"body": "Olá!"}, format="json").status_code == 201


def test_notifications_mark_read(make_candidate, client_for):
    a, b = make_candidate(), make_candidate()
    client_for(a).post("/api/connections/request/", {"user_id": b.id}, format="json")
    client = client_for(b)
    items = client.get("/api/notifications/").data["results"]
    assert len(items) == 1 and not items[0]["is_read"]
    client.post(f"/api/notifications/{items[0]['id']}/read/")
    assert client.get("/api/notifications/", {"unread": 1}).data["count"] == 0
    client_for(a).post("/api/posts/", {"content": "x"}, format="json")
    assert client.post("/api/notifications/read-all/").status_code == 200
    assert client_for(a).get("/api/notifications/").data["count"] == 0  # no notification for own actions
