"""Build matching inputs from the database.

Privacy / fairness: only professional information is used. Name, photo, e-mail,
age, gender, race, religion, disability or any other personal attribute are never
read here (the profile model does not even store protected attributes), and the
texts sent to the embedding model contain no name or contact data.
"""
from __future__ import annotations

from collections import defaultdict

from django.db.models import Prefetch

from apps.core.choices import JobCategory
from apps.core.models import Skill
from apps.jobs.models import Job, JobSkill
from apps.profiles.models import CandidateProfile, CandidateSkill

from . import embeddings
from .models import CandidateEmbedding, JobEmbedding
from .scoring import CandidateData, ExperienceItem, JobData

# Fields that must never influence matching (checked by tests).
EXCLUDED_CANDIDATE_FIELDS = {"full_name", "avatar_path", "cover_path", "user", "cv_path", "cv_filename"}


def candidate_queryset():
    return CandidateProfile.objects.select_related("user").prefetch_related(
        Prefetch("skills", queryset=CandidateSkill.objects.select_related("skill")),
        "experiences", "educations", "certifications",
    )


def job_queryset():
    return Job.objects.select_related("company").prefetch_related(
        Prefetch("skills", queryset=JobSkill.objects.select_related("skill"))
    )


# -- texts --------------------------------------------------------------------
def candidate_texts(p: CandidateProfile) -> dict[str, str]:
    skills = ", ".join(cs.skill.name for cs in p.skills.all())
    exps = list(p.experiences.all())
    exp_desc = "\n".join(f"{e.title}. {e.description}".strip() for e in exps if e.title or e.description)
    has_descriptions = any(e.description.strip() for e in exps)
    activities = exp_desc if has_descriptions else (exp_desc + "\n" + p.about).strip() if (exps or p.about) else ""
    categories = ", ".join(JobCategory(c).label for c in p.preferred_categories if c in JobCategory.values)
    career = "\n".join(x for x in [p.professional_interests, p.career_goals, categories] if x)
    titles = "; ".join([p.headline] + [e.title for e in exps] if p.headline else [e.title for e in exps])
    fields = ", ".join(e.field_of_study for e in p.educations.all() if e.field_of_study)
    profile = "\n".join(x for x in [p.headline, p.about, skills, exp_desc, fields, p.professional_interests] if x)
    return {"profile": profile, "activities": activities, "career": career, "titles": titles}


def job_texts(j: Job) -> dict[str, str]:
    skills = ", ".join(js.skill.name for js in j.skills.all())
    category = JobCategory(j.category).label if j.category in JobCategory.values else ""
    return {
        "profile": "\n".join(x for x in [j.title, category, j.description, j.responsibilities, skills] if x),
        "responsibilities": (j.responsibilities or j.description)[:4000],
        "career": f"{j.title}. {category}. {j.description[:600]}",
        "title": j.title,
    }


# -- embeddings persistence (pgvector) ----------------------------------------
def ensure_candidate_embedding(p: CandidateProfile) -> CandidateEmbedding:
    texts = candidate_texts(p)
    source_hash = embeddings.text_hash(*texts.values())
    current = CandidateEmbedding.objects.filter(candidate=p).first()
    if current and current.source_hash == source_hash:
        return current
    vec = embeddings.encode([texts["profile"], texts["activities"], texts["career"], texts["titles"]])
    values = {
        "profile_vector": vec[0] if texts["profile"] else None,
        "activities_vector": vec[1] if texts["activities"] else None,
        "career_vector": vec[2] if texts["career"] else None,
        "titles_vector": vec[3] if texts["titles"] else None,
        "source_hash": source_hash,
        "model_name": embeddings.model_name(),
    }
    obj, _ = CandidateEmbedding.objects.update_or_create(candidate=p, defaults=values)
    return obj


def ensure_job_embedding(j: Job) -> JobEmbedding:
    texts = job_texts(j)
    source_hash = embeddings.text_hash(*texts.values(), j.education_field)
    current = JobEmbedding.objects.filter(job=j).first()
    if current and current.source_hash == source_hash:
        return current
    vec = embeddings.encode([texts["profile"], texts["responsibilities"], texts["career"], texts["title"]])
    obj, _ = JobEmbedding.objects.update_or_create(job=j, defaults={
        "profile_vector": vec[0], "responsibilities_vector": vec[1], "career_vector": vec[2], "title_vector": vec[3],
        "source_hash": source_hash, "model_name": embeddings.model_name(),
    })
    return obj


def _vec(value):
    return None if value is None else list(value)


# -- feature objects ---------------------------------------------------------------
def candidate_data(p: CandidateProfile, emb: CandidateEmbedding | None = None) -> CandidateData:
    emb = emb or ensure_candidate_embedding(p)
    texts = candidate_texts(p)
    skills = list(p.skills.all())
    return CandidateData(
        id=p.id,
        skills={cs.skill_id: cs.level for cs in skills},
        skill_names={cs.skill_id: cs.skill.name for cs in skills},
        experiences=[ExperienceItem(e.title, e.start_date, None if e.is_current else e.end_date, e.description) for e in p.experiences.all()],
        education_levels=[e.level for e in p.educations.all()],
        education_fields=[e.field_of_study for e in p.educations.all() if e.field_of_study],
        certifications=[c.name for c in p.certifications.all()],
        city=p.city, state=p.state,
        preferred_work_arrangements=list(p.preferred_work_arrangements),
        preferred_employment_types=list(p.preferred_employment_types),
        preferred_locations=list(p.preferred_locations),
        preferred_categories=list(p.preferred_categories),
        salary_expectation=p.salary_expectation,
        open_to_relocation=p.open_to_relocation,
        has_activity_text=bool(texts["activities"].strip()),
        has_career_text=bool(texts["career"].strip()),
        activities_vector=_vec(emb.activities_vector),
        career_vector=_vec(emb.career_vector),
        titles_vector=_vec(emb.titles_vector),
    )


def job_data(j: Job, emb: JobEmbedding | None = None) -> JobData:
    emb = emb or ensure_job_embedding(j)
    js = list(j.skills.all())
    return JobData(
        id=j.id, title=j.title, category=j.category, seniority=j.seniority, employment_type=j.employment_type,
        work_arrangement=j.work_arrangement, city=j.city, state=j.state,
        required_skills=[s.skill_id for s in js if s.is_required],
        desired_skills=[s.skill_id for s in js if not s.is_required],
        skill_names={s.skill_id: s.skill.name for s in js},
        min_years_experience=j.min_years_experience,
        required_education_level=j.required_education_level, education_field=j.education_field,
        education_required=j.education_required, certifications=list(j.certifications),
        certifications_required=j.certifications_required, salary_max=j.salary_max,
        responsibilities_vector=_vec(emb.responsibilities_vector), career_vector=_vec(emb.career_vector),
        title_vector=_vec(emb.title_vector),
    )


def related_map(skill_ids: set[int]) -> dict[int, set[int]]:
    rel: dict[int, set[int]] = defaultdict(set)
    through = Skill.related.through
    for a, b in through.objects.filter(from_skill_id__in=skill_ids).values_list("from_skill_id", "to_skill_id"):
        rel[a].add(b)
    return rel
