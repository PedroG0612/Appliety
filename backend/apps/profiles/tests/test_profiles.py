import pytest

from apps.core.storage import MemoryStorage
from apps.jobs.models import Application, Job
from apps.profiles.models import CandidateProfile

pytestmark = pytest.mark.django_db


def test_candidate_profile_edit_persists(make_candidate, client_for):
    user = make_candidate()
    client = client_for(user)
    r = client.patch("/api/profiles/me/", {"headline": "Dev Python", "city": "Recife", "state": "PE", "preferred_work_arrangements": ["REMOTO", "REMOTO"]}, format="json")
    assert r.status_code == 200
    again = client.get("/api/profiles/me/").data
    assert again["headline"] == "Dev Python" and again["preferred_work_arrangements"] == ["REMOTO"]
    assert client.patch("/api/profiles/me/", {"state": "XX"}, format="json").status_code == 400


def test_skills_are_normalised_with_aliases(make_candidate, client_for):
    client = client_for(make_candidate())
    r = client.put("/api/profiles/me/skills/", {"skills": [{"name": "ReactJS"}, {"name": "react.js"}, {"name": "Java"}, {"name": "JS"}]}, format="json")
    names = sorted(s["name"] for s in r.data["skills"])
    assert names == ["Java", "JavaScript", "React"]  # aliases merged, Java != JavaScript


def test_experience_validation(make_candidate, client_for):
    client = client_for(make_candidate())
    bad = client.post("/api/profiles/me/experiences/", {"title": "Dev", "company_name": "X", "start_date": "2022-01-01", "end_date": "2021-01-01"}, format="json")
    assert bad.status_code == 400
    ok = client.post("/api/profiles/me/experiences/", {"title": "Dev", "company_name": "X", "start_date": "2022-01-01", "is_current": True}, format="json")
    assert ok.status_code == 201 and ok.data["end_date"] is None


def test_section_ownership(make_candidate, client_for):
    a, b = make_candidate(), make_candidate()
    exp = client_for(a).post("/api/profiles/me/experiences/", {"title": "Dev", "company_name": "X", "start_date": "2022-01-01", "is_current": True}, format="json").data
    assert client_for(b).delete(f"/api/profiles/me/experiences/{exp['id']}/").status_code == 404


def test_avatar_upload_is_processed(make_candidate, client_for, png_file):
    client = client_for(make_candidate())
    r = client.post("/api/profiles/me/image/avatar/", {"file": png_file()}, format="multipart")
    assert r.status_code == 200 and r.data["avatar_url"].endswith(".webp")
    stored = [k for k in MemoryStorage.objects if k[1].startswith("avatar/")]
    assert len(stored) == 1
    bad = client.post("/api/profiles/me/image/avatar/", {"file": _text_file()}, format="multipart")
    assert bad.status_code == 400


def _text_file():
    import io

    f = io.BytesIO(b"isto nao e imagem")
    f.name = "foto.png"
    return f


def test_cv_is_private(make_candidate, make_company, client_for, pdf_file):
    cand = make_candidate()
    client_for(cand).post("/api/profiles/me/cv/", {"file": pdf_file()}, format="multipart")
    profile = cand.candidate_profile
    profile.refresh_from_db()
    assert profile.cv_path.startswith("cv/")
    url = f"/api/profiles/{profile.id}/cv-url/"
    assert client_for(cand).get(url).status_code == 200
    company = make_company()
    assert client_for(company).get(url).status_code == 403  # no application yet
    job = Job.objects.create(company=company.company_profile, title="Vaga", description="x" * 40, category="DESENVOLVIMENTO",
                             seniority="JUNIOR", employment_type="CLT", work_arrangement="REMOTO", status="PUBLICADA")
    Application.objects.create(job=job, candidate=profile, cv_path=profile.cv_path)
    assert client_for(company).get(url).status_code == 200
    assert client_for(make_candidate()).get(url).status_code == 403


def test_visibility_rules(make_candidate, make_company, client_for):
    owner = make_candidate()
    profile = owner.candidate_profile
    other = make_candidate()
    profile.visibility = CandidateProfile.Visibility.PRIVATE
    profile.save()
    assert client_for(other).get(f"/api/profiles/{profile.id}/").status_code == 403
    assert client_for(owner).get(f"/api/profiles/{profile.id}/").status_code == 200
    profile.visibility = CandidateProfile.Visibility.PUBLIC
    profile.open_to_recommendations = False
    profile.save()
    assert client_for(other).get(f"/api/profiles/{profile.id}/").status_code == 200
    assert client_for(make_company()).get(f"/api/profiles/{profile.id}/").status_code == 403  # opted out of recruiters


def test_completeness_is_reported(make_candidate, client_for):
    data = client_for(make_candidate()).get("/api/profiles/me/").data
    assert 0 <= data["completeness"]["percent"] < 100 and "Habilidades (3+)" in data["completeness"]["missing"]


def test_company_profile_edit_and_logo(make_company, client_for, png_file):
    client = client_for(make_company())
    r = client.patch("/api/companies/me/", {"industry": "Tecnologia", "website": "https://exemplo.com.br"}, format="json")
    assert r.status_code == 200 and r.data["industry"] == "Tecnologia"
    logo = client.post("/api/companies/me/image/logo/", {"file": png_file()}, format="multipart")
    assert logo.status_code == 200 and logo.data["logo_url"]
