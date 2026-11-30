"""Unit tests of the pure scoring functions (no database)."""
from datetime import date

import pytest

from apps.matching import scoring as s
from apps.matching.models import DEFAULT_WEIGHTS

W = DEFAULT_WEIGHTS
PY, DJ, PG, JAVA, JS, REACT, TS = 1, 2, 3, 4, 5, 6, 7
NAMES = {PY: "Python", DJ: "Django", PG: "PostgreSQL", JAVA: "Java", JS: "JavaScript", REACT: "React", TS: "TypeScript"}
RELATED = {DJ: {PY}, PY: {DJ}, REACT: {JS, TS}, JS: {TS, REACT}, TS: {JS, REACT}}


def job(**kw):
    base = dict(id=1, title="Dev back-end", category="DESENVOLVIMENTO", seniority="PLENO", employment_type="CLT",
                work_arrangement="REMOTO", required_skills=[PY, DJ], desired_skills=[PG], skill_names=NAMES)
    base.update(kw)
    return s.JobData(**base)


def cand(**kw):
    base = dict(id=1, skills={PY: "AVANCADO", DJ: "AVANCADO", PG: "AVANCADO"}, skill_names=NAMES)
    base.update(kw)
    return s.CandidateData(**base)


# -- skills ---------------------------------------------------------------------------
def test_skills_full_match():
    r = s.score_skills(cand(), job(), RELATED)
    assert r.status == s.EVALUATED and r.score == pytest.approx(1.0)
    assert set(r.details["matched"]) == {"Python", "Django", "PostgreSQL"}


def test_required_weighs_more_than_desired():
    only_required = s.score_skills(cand(skills={PY: "AVANCADO", DJ: "AVANCADO"}), job(), RELATED)
    only_desired = s.score_skills(cand(skills={PG: "AVANCADO"}), job(), RELATED)
    assert only_required.score == pytest.approx(0.75)
    assert only_desired.score == pytest.approx(0.25)
    assert only_desired.details["missing_required"] == ["Python", "Django"]


def test_java_is_not_javascript():
    r = s.score_skills(cand(skills={JAVA: "AVANCADO"}), job(required_skills=[JS], desired_skills=[]), RELATED)
    assert r.score == 0 and r.details["missing_required"] == ["JavaScript"] and not r.details["partial"]


def test_related_skill_gives_partial_credit():
    r = s.score_skills(cand(skills={TS: "AVANCADO"}), job(required_skills=[REACT], desired_skills=[]), RELATED)
    assert r.score == pytest.approx(0.5)
    assert r.details["partial"] == [{"skill": "React", "via": "TypeScript"}]


def test_skill_level_factor():
    basic = s.score_skills(cand(skills={PY: "BASICO", DJ: "BASICO"}), job(desired_skills=[]), RELATED)
    assert basic.score == pytest.approx(0.7)


def test_no_candidate_skills_is_insufficient_not_zero():
    r = s.score_skills(cand(skills={}), job(), RELATED)
    assert r.status == s.INSUFFICIENT and r.score is None


def test_job_without_skills_is_not_applicable():
    assert s.score_skills(cand(), job(required_skills=[], desired_skills=[]), RELATED).status == s.NOT_APPLICABLE


# -- experience -----------------------------------------------------------------------------
def test_entry_level_job_does_not_penalise_no_experience():
    r = s.score_experience(cand(), job(seniority="ESTAGIO"))
    assert r.status == s.EVALUATED and r.score >= 0.8 and r.details["entry_level"]


def test_senior_job_without_experience_is_insufficient():
    assert s.score_experience(cand(), job(seniority="SENIOR")).status == s.INSUFFICIENT


def test_years_merge_overlapping_periods():
    exps = [s.ExperienceItem("A", date(2020, 1, 1), date(2022, 1, 1)), s.ExperienceItem("B", date(2021, 1, 1), date(2023, 1, 1))]
    assert s.total_years(exps, today=date(2024, 1, 1)) == pytest.approx(3.0, abs=0.05)


def test_more_relevant_years_score_higher():
    today = date(2025, 1, 1)
    junior = cand(experiences=[s.ExperienceItem("Dev", date(2023, 1, 1), None)])
    senior = cand(experiences=[s.ExperienceItem("Dev", date(2017, 1, 1), None)])
    j = job(seniority="SENIOR")
    assert s.score_experience(senior, j, today).score > s.score_experience(junior, j, today).score


# -- education -------------------------------------------------------------------------------
def test_education_not_applicable_when_job_does_not_ask():
    assert s.score_education(cand(), job()).status == s.NOT_APPLICABLE


def test_optional_education_missing_is_not_penalised():
    r = s.score_education(cand(), job(required_education_level="GRADUACAO", education_required=False))
    assert r.status == s.INSUFFICIENT  # no info -> excluded, not zero


def test_education_level_comparison():
    ok = s.score_education(cand(education_levels=["MESTRADO"]), job(required_education_level="GRADUACAO", education_required=True))
    low = s.score_education(cand(education_levels=["MEDIO"]), job(required_education_level="GRADUACAO", education_required=True))
    assert ok.score == 1.0 and low.score < 0.5


def test_desirable_certification_only_adds():
    j = job(certifications=["AWS Cloud Practitioner"], certifications_required=False)
    assert s.score_education(cand(certifications=[]), j).status == s.INSUFFICIENT
    assert s.score_education(cand(certifications=["AWS Cloud Practitioner"]), j).score == 1.0


# -- preferences ---------------------------------------------------------------------------
def test_undeclared_preferences_are_insufficient():
    assert s.score_preferences(cand(), job()).status == s.INSUFFICIENT


def test_preferences_match_and_mismatch():
    good = s.score_preferences(cand(preferred_work_arrangements=["REMOTO"], preferred_employment_types=["CLT"]), job())
    bad = s.score_preferences(cand(preferred_work_arrangements=["PRESENCIAL"], preferred_employment_types=["ESTAGIO"]), job())
    assert good.score == 1.0 and bad.score < 0.5


def test_location_ignored_for_remote_jobs():
    r = s.score_preferences(cand(state="RS", preferred_work_arrangements=["REMOTO"]), job(work_arrangement="REMOTO", state="SP", city="São Paulo"))
    assert "location" not in r.details["checks"]


def test_salary_only_when_both_declared():
    r = s.score_preferences(cand(salary_expectation=10000, preferred_work_arrangements=["REMOTO"]), job(salary_max=8000))
    assert r.details["checks"]["salary"] == 0.2
    r2 = s.score_preferences(cand(salary_expectation=None, preferred_work_arrangements=["REMOTO"]), job(salary_max=8000))
    assert "salary" not in r2.details["checks"]


# -- combination / normalisation --------------------------------------------------------------
def test_weights_sum_to_one():
    assert sum(W.values()) == pytest.approx(1.0)


def test_normalisation_uses_only_evaluated_dimensions():
    dims = [
        s.DimensionResult("skills", s.EVALUATED, 1.0),
        s.DimensionResult("experience", s.EVALUATED, 0.5),
        s.DimensionResult("education", s.NOT_APPLICABLE),
        s.DimensionResult("responsibilities", s.INSUFFICIENT),
        s.DimensionResult("preferences", s.INSUFFICIENT),
        s.DimensionResult("career", s.INSUFFICIENT),
    ]
    out = s.combine(dims, W)
    assert out.score == pytest.approx((0.30 * 1 + 0.20 * 0.5) / 0.50, abs=1e-3)
    assert out.coverage == pytest.approx(0.50 / 0.90, abs=1e-3)  # education is N/A -> not in the denominator
    assert out.rank_score == pytest.approx(out.score * (0.7 + 0.3 * out.coverage), abs=1e-3)


def test_missing_info_scores_higher_than_genuine_mismatch():
    missing = s.combine([s.DimensionResult("skills", s.EVALUATED, 1.0), s.DimensionResult("preferences", s.INSUFFICIENT)], W)
    mismatch = s.combine([s.DimensionResult("skills", s.EVALUATED, 1.0), s.DimensionResult("preferences", s.EVALUATED, 0.0)], W)
    assert missing.score > mismatch.score


def test_nothing_evaluable_returns_none():
    assert s.combine([s.DimensionResult("skills", s.INSUFFICIENT)], W) is None


def test_custom_weights_change_ranking():
    dims = [s.DimensionResult("skills", s.EVALUATED, 1.0), s.DimensionResult("preferences", s.EVALUATED, 0.0)]
    skills_heavy = s.combine(dims, {**W, "skills": 0.9, "preferences": 0.1})
    prefs_heavy = s.combine(dims, {**W, "skills": 0.1, "preferences": 0.9})
    assert skills_heavy.score > prefs_heavy.score


def test_explanation_lists_every_dimension():
    out = s.score_pair(cand(preferred_work_arrangements=["REMOTO"]), job(), W, RELATED)
    bd = out.breakdown(W)
    assert [d["key"] for d in bd["dimensions"]] == list(W)
    assert all(d["label"] and "status" in d for d in bd["dimensions"])
    assert out.summary


def test_ranking_is_deterministic_and_consistent():
    strong, weak = cand(), cand(id=2, skills={JAVA: "AVANCADO"})
    a1, a2 = s.score_pair(strong, job(), W, RELATED), s.score_pair(strong, job(), W, RELATED)
    b = s.score_pair(weak, job(), W, RELATED)
    assert a1.score == a2.score and a1.rank_score > b.rank_score


def test_semantic_scale_bounds():
    assert s.semantic_scale(0.0) == 0 and s.semantic_scale(1.0) == 1 and s.semantic_scale(None) is None
