"""Hybrid explainable scoring. Pure functions over plain data (no database access).

Each dimension returns a DimensionResult with one of three statuses:
  * evaluated        -> has a score in [0, 1]
  * insufficient     -> the candidate did not provide the information needed
  * not_applicable   -> the job does not ask for this criterion
Only evaluated dimensions enter the weighted average (see ``combine``).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

from apps.core.choices import EDUCATION_ORDER, SENIORITY_ORDER, SKILL_LEVEL_FACTOR, Seniority, WorkArrangement
from apps.core.models import normalize_text

ALGORITHM_VERSION = "hybrid-1.0"
EVALUATED, INSUFFICIENT, NOT_APPLICABLE = "evaluated", "insufficient", "not_applicable"
LABELS = {
    "skills": "Habilidades técnicas",
    "experience": "Experiência profissional",
    "education": "Formação e certificações",
    "responsibilities": "Alinhamento de responsabilidades",
    "preferences": "Preferências do candidato",
    "career": "Alinhamento de carreira",
}
# Default minimum years when the job does not state one.
SENIORITY_MIN_YEARS = {Seniority.INTERN: 0, Seniority.JUNIOR: 0, Seniority.MID: 2, Seniority.SENIOR: 5, Seniority.LEAD: 8}
# Cosine similarity of the multilingual MiniLM rarely goes below ~0.1 for unrelated
# texts or above ~0.8 for paraphrases; this window is mapped linearly to [0, 1].
SEM_LOW, SEM_HIGH = 0.20, 0.72


def semantic_scale(cos: float | None) -> float | None:
    if cos is None:
        return None
    return max(0.0, min(1.0, (cos - SEM_LOW) / (SEM_HIGH - SEM_LOW)))


# -- inputs --------------------------------------------------------------------
@dataclass
class ExperienceItem:
    title: str
    start: date
    end: date | None
    description: str = ""


@dataclass
class CandidateData:
    id: int
    skills: dict[int, str] = field(default_factory=dict)          # skill_id -> level ("" if unknown)
    skill_names: dict[int, str] = field(default_factory=dict)
    experiences: list[ExperienceItem] = field(default_factory=list)
    education_levels: list[str] = field(default_factory=list)
    education_fields: list[str] = field(default_factory=list)
    certifications: list[str] = field(default_factory=list)
    city: str = ""
    state: str = ""
    preferred_work_arrangements: list[str] = field(default_factory=list)
    preferred_employment_types: list[str] = field(default_factory=list)
    preferred_locations: list[str] = field(default_factory=list)
    preferred_categories: list[str] = field(default_factory=list)
    salary_expectation: int | None = None
    open_to_relocation: bool = False
    has_activity_text: bool = False
    has_career_text: bool = False
    activities_vector: list | None = None
    career_vector: list | None = None
    titles_vector: list | None = None


@dataclass
class JobData:
    id: int
    title: str
    category: str
    seniority: str
    employment_type: str
    work_arrangement: str
    city: str = ""
    state: str = ""
    required_skills: list[int] = field(default_factory=list)
    desired_skills: list[int] = field(default_factory=list)
    skill_names: dict[int, str] = field(default_factory=dict)
    min_years_experience: int | None = None
    required_education_level: str = ""
    education_field: str = ""
    education_required: bool = False
    certifications: list[str] = field(default_factory=list)
    certifications_required: bool = False
    salary_max: int | None = None
    responsibilities_vector: list | None = None
    career_vector: list | None = None
    title_vector: list | None = None
    education_field_vector: list | None = None


@dataclass
class DimensionResult:
    key: str
    status: str
    score: float | None = None
    explanation: str = ""
    details: dict = field(default_factory=dict)

    @property
    def level(self) -> str | None:
        if self.status != EVALUATED:
            return None
        return "forte" if self.score >= 0.75 else "parcial" if self.score >= 0.4 else "fraca"


# -- helpers -------------------------------------------------------------------
def total_years(experiences: list[ExperienceItem], today: date | None = None) -> float:
    """Years of experience with overlapping periods merged (two jobs at once count once)."""
    today = today or date.today()
    spans = sorted((e.start, e.end or today) for e in experiences if e.start)
    merged: list[list[date]] = []
    for start, end in spans:
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return round(sum((end - start).days for start, end in merged) / 365.25, 1)


def _names(ids, names: dict[int, str]) -> list[str]:
    return [names.get(i, "?") for i in ids]


# -- 1. technical skills (30%) ---------------------------------------------------
def score_skills(c: CandidateData, j: JobData, related: dict[int, set[int]]) -> DimensionResult:
    job_skills = j.required_skills + j.desired_skills
    if not job_skills:
        return DimensionResult("skills", NOT_APPLICABLE, explanation="A vaga não lista habilidades técnicas.")
    if not c.skills:
        return DimensionResult("skills", INSUFFICIENT, explanation="O perfil ainda não tem habilidades cadastradas.")

    matched, partial, missing_req, missing_des = [], [], [], []

    def credit(skill_id: int, required: bool) -> float:
        if skill_id in c.skills:
            matched.append(j.skill_names.get(skill_id, c.skill_names.get(skill_id, "?")))
            return SKILL_LEVEL_FACTOR.get(c.skills[skill_id], 0.9)  # unknown level: small uncertainty
        via = [s for s in related.get(skill_id, set()) if s in c.skills]
        if via:
            partial.append({"skill": j.skill_names.get(skill_id, "?"), "via": c.skill_names.get(via[0], "?")})
            return 0.5
        (missing_req if required else missing_des).append(j.skill_names.get(skill_id, "?"))
        return 0.0

    req = [credit(s, True) for s in j.required_skills]
    des = [credit(s, False) for s in j.desired_skills]
    req_score = sum(req) / len(req) if req else None
    des_score = sum(des) / len(des) if des else None
    if req_score is not None and des_score is not None:
        score = 0.75 * req_score + 0.25 * des_score
    else:
        score = req_score if req_score is not None else des_score

    n_req_ok = sum(1 for s in j.required_skills if s in c.skills)
    parts = []
    if j.required_skills:
        parts.append(f"{n_req_ok} de {len(j.required_skills)} habilidades essenciais")
    if partial:
        parts.append(f"{len(partial)} relacionada(s)")
    if missing_req:
        parts.append("faltam: " + ", ".join(missing_req[:3]))
    return DimensionResult(
        "skills", EVALUATED, round(score, 4), "; ".join(parts) or "Habilidades desejáveis avaliadas",
        {"matched": matched, "partial": partial, "missing_required": missing_req, "missing_desired": missing_des,
         "required_score": req_score, "desired_score": des_score},
    )


# -- 2. professional experience (20%) ------------------------------------------
def score_experience(c: CandidateData, j: JobData, today: date | None = None) -> DimensionResult:
    min_years = j.min_years_experience if j.min_years_experience is not None else SENIORITY_MIN_YEARS.get(j.seniority, 0)
    entry_level = SENIORITY_ORDER.get(j.seniority, 2) <= SENIORITY_ORDER[Seniority.JUNIOR]
    if not c.experiences:
        if min_years == 0:
            return DimensionResult(
                "experience", EVALUATED, 0.8,
                "Vaga de entrada: experiência prévia não é exigida",
                {"years": 0, "min_years": 0, "entry_level": True},
            )
        return DimensionResult(
            "experience", INSUFFICIENT,
            explanation=f"A vaga pede cerca de {min_years} ano(s) de experiência e o perfil não lista experiências.",
            details={"min_years": min_years},
        )
    years = total_years(c.experiences, today)
    if min_years == 0:
        seniority_fit = 1.0
    elif years >= min_years:
        seniority_fit = 1.0
    else:
        seniority_fit = 0.3 + 0.7 * (years / min_years)
    if entry_level and years > min_years + 8:
        seniority_fit = min(seniority_fit, 0.85)  # likely over-qualified; mild, not a rejection

    from .embeddings import cosine

    title_cos = cosine(c.titles_vector, j.title_vector)
    title_rel = semantic_scale(title_cos)
    if title_rel is None:
        score = seniority_fit
    else:
        score = 0.55 * title_rel + 0.45 * seniority_fit
    rel_txt = "" if title_rel is None else ("cargos anteriores muito relacionados" if title_rel >= 0.7 else
                                             "cargos anteriores parcialmente relacionados" if title_rel >= 0.35 else
                                             "cargos anteriores pouco relacionados")
    yrs_txt = f"{years:g} ano(s) de experiência" + (f" (vaga sugere {min_years}+)" if min_years else "")
    return DimensionResult(
        "experience", EVALUATED, round(score, 4), "; ".join(p for p in [yrs_txt, rel_txt] if p),
        {"years": years, "min_years": min_years, "seniority_fit": round(seniority_fit, 3),
         "title_similarity": None if title_cos is None else round(title_cos, 3)},
    )


# -- 3. education and certifications (10%) ------------------------------------
def score_education(c: CandidateData, j: JobData) -> DimensionResult:
    parts: list[float] = []
    notes: list[str] = []
    details: dict = {}
    asks_level = bool(j.required_education_level)
    asks_field = bool(j.education_field)
    asks_certs = bool(j.certifications)
    if not (asks_level or asks_field or asks_certs):
        return DimensionResult("education", NOT_APPLICABLE, explanation="A vaga não especifica formação ou certificações.")

    has_edu = bool(c.education_levels)
    if asks_level:
        if has_edu:
            best = max(EDUCATION_ORDER.get(level, 0) for level in c.education_levels)
            need = EDUCATION_ORDER.get(j.required_education_level, 0)
            value = 1.0 if best >= need else 0.6 if best == need - 1 else 0.2
            if not j.education_required:
                value = max(value, 0.6)  # desirable only: never a strong penalty
            parts.append(value)
            notes.append("nível de formação atende" if value >= 1 else "nível de formação abaixo do pedido")
        elif j.education_required:
            details["education_missing"] = True
    if asks_field and c.education_fields:
        from .embeddings import cosine, encode_one_cached

        field_vec = j.education_field_vector or list(encode_one_cached(j.education_field))
        best_cos = max((cosine(list(encode_one_cached(f)), field_vec) or 0.0) for f in c.education_fields)
        sim = semantic_scale(best_cos) or 0.0
        parts.append(sim)
        notes.append("área de formação relacionada" if sim >= 0.5 else "área de formação diferente")
        details["field_similarity"] = round(best_cos, 3)
    if asks_certs:
        have = [normalize_text(x) for x in c.certifications]
        hits = [cert for cert in j.certifications if any(normalize_text(cert) in h or h in normalize_text(cert) for h in have if h)]
        details["certifications_matched"] = hits
        if j.certifications_required:
            parts.append(len(hits) / len(j.certifications))
            notes.append(f"{len(hits)} de {len(j.certifications)} certificações exigidas")
        elif hits:
            parts.append(1.0)  # desirable certifications only add, never subtract
            notes.append(f"possui {len(hits)} certificação(ões) desejável(is)")
    if not parts:
        return DimensionResult(
            "education", INSUFFICIENT, explanation="O perfil não informa a formação pedida pela vaga.", details=details
        )
    return DimensionResult("education", EVALUATED, round(sum(parts) / len(parts), 4), "; ".join(notes).capitalize(), details)


# -- 4. responsibilities alignment (15%) — semantic --------------------------
def score_responsibilities(c: CandidateData, j: JobData) -> DimensionResult:
    from .embeddings import cosine

    if not c.has_activity_text or c.activities_vector is None:
        return DimensionResult("responsibilities", INSUFFICIENT,
                               explanation="O perfil não descreve atividades ou experiências anteriores.")
    cos = cosine(c.activities_vector, j.responsibilities_vector)
    if cos is None:
        return DimensionResult("responsibilities", NOT_APPLICABLE, explanation="A vaga não descreve responsabilidades.")
    score = semantic_scale(cos)
    text = ("Atividades anteriores muito parecidas com as responsabilidades da vaga" if score >= 0.7 else
            "Atividades anteriores parcialmente relacionadas às responsabilidades" if score >= 0.35 else
            "Atividades anteriores pouco relacionadas às responsabilidades")
    return DimensionResult("responsibilities", EVALUATED, round(score, 4), text, {"cosine": round(cos, 3)})


# -- 5. candidate preferences (15%) -------------------------------------------
ARRANGEMENT_COMPAT = {
    (WorkArrangement.REMOTE, WorkArrangement.HYBRID): 0.4,
    (WorkArrangement.HYBRID, WorkArrangement.REMOTE): 0.8,
    (WorkArrangement.HYBRID, WorkArrangement.ONSITE): 0.5,
    (WorkArrangement.ONSITE, WorkArrangement.HYBRID): 0.8,
    (WorkArrangement.ONSITE, WorkArrangement.REMOTE): 0.6,
}
EMPLOYMENT_COMPAT = {("CLT", "PJ"): 0.5, ("PJ", "CLT"): 0.6, ("PJ", "FREELANCER"): 0.7, ("FREELANCER", "PJ"): 0.7}


def score_preferences(c: CandidateData, j: JobData) -> DimensionResult:
    checks: dict[str, float] = {}
    notes: list[str] = []
    if c.preferred_work_arrangements:
        if j.work_arrangement in c.preferred_work_arrangements:
            checks["work_arrangement"] = 1.0
        else:
            checks["work_arrangement"] = max(ARRANGEMENT_COMPAT.get((p, j.work_arrangement), 0.0) for p in c.preferred_work_arrangements)
        notes.append("modelo de trabalho compatível" if checks["work_arrangement"] >= 0.75 else "modelo de trabalho diferente do preferido")
    if j.work_arrangement != WorkArrangement.REMOTE and (j.city or j.state):
        prefs = [normalize_text(p) for p in c.preferred_locations]
        job_city, job_state = normalize_text(j.city), normalize_text(j.state)
        if prefs:
            hit = any(p and (p == job_city or p == job_state or (job_city and job_city in p)) for p in prefs)
            checks["location"] = 1.0 if hit else (0.6 if c.open_to_relocation else 0.15)
        elif c.state:
            same_city = job_city and normalize_text(c.city) == job_city
            same_state = normalize_text(c.state) == job_state
            checks["location"] = 1.0 if same_city or (same_state and not job_city) else 0.8 if same_state else (0.6 if c.open_to_relocation else 0.3)
        if "location" in checks:
            notes.append("localização compatível" if checks["location"] >= 0.75 else "localização diferente da preferida")
    if c.preferred_employment_types:
        if j.employment_type in c.preferred_employment_types:
            checks["employment_type"] = 1.0
        else:
            checks["employment_type"] = max(EMPLOYMENT_COMPAT.get((p, j.employment_type), 0.0) for p in c.preferred_employment_types)
        notes.append("tipo de contratação compatível" if checks["employment_type"] >= 0.75 else "tipo de contratação diferente")
    if c.salary_expectation and j.salary_max:
        ratio = j.salary_max / c.salary_expectation
        checks["salary"] = 1.0 if ratio >= 1 else 0.6 if ratio >= 0.85 else 0.2
        notes.append("faixa salarial compatível" if checks["salary"] >= 1 else "faixa salarial abaixo da pretensão")
    if c.preferred_categories:
        checks["category"] = 1.0 if j.category in c.preferred_categories else 0.2
        notes.append("área de interesse" if checks["category"] >= 1 else "fora das áreas preferidas")
    if not checks:
        return DimensionResult("preferences", INSUFFICIENT, explanation="O candidato não declarou preferências de trabalho.")
    score = sum(checks.values()) / len(checks)
    return DimensionResult("preferences", EVALUATED, round(score, 4), "; ".join(notes).capitalize(), {"checks": checks})


# -- 6. career alignment (10%) — semantic ---------------------------------------
def score_career(c: CandidateData, j: JobData) -> DimensionResult:
    from .embeddings import cosine

    if c.has_career_text and c.career_vector is not None:
        cos = cosine(c.career_vector, j.career_vector)
        if cos is not None:
            score = semantic_scale(cos)
            text = ("Vaga alinhada aos interesses e objetivos de carreira" if score >= 0.6 else
                    "Vaga parcialmente alinhada aos objetivos de carreira" if score >= 0.3 else
                    "Vaga distante dos objetivos de carreira declarados")
            return DimensionResult("career", EVALUATED, round(score, 4), text, {"cosine": round(cos, 3)})
    if c.preferred_categories:
        ok = j.category in c.preferred_categories
        return DimensionResult("career", EVALUATED, 1.0 if ok else 0.15,
                               "Área da vaga está entre as desejadas" if ok else "Área da vaga fora das áreas desejadas",
                               {"category_match": ok})
    return DimensionResult("career", INSUFFICIENT, explanation="O candidato não informou interesses ou objetivos de carreira.")


# -- combination -----------------------------------------------------------------
@dataclass
class MatchOutcome:
    score: float
    coverage: float
    rank_score: float
    dimensions: list[DimensionResult]
    summary: str

    def breakdown(self, weights: dict[str, float]) -> dict:
        return {
            "algorithm_version": ALGORITHM_VERSION,
            "dimensions": [
                {"key": d.key, "label": LABELS[d.key], "weight": round(weights[d.key], 4), "status": d.status,
                 "score": d.score, "level": d.level, "explanation": d.explanation, "details": d.details}
                for d in self.dimensions
            ],
        }


def combine(dimensions: list[DimensionResult], weights: dict[str, float]) -> MatchOutcome | None:
    """Weighted mean over evaluated dimensions only.

    score    = Σ wᵢ·sᵢ / Σ wᵢ              (i ∈ evaluated)
    coverage = Σ wᵢ (evaluated) / Σ wᵢ (evaluated + insufficient)
    rank     = score × (0.7 + 0.3 × coverage)
    Not-applicable criteria do not lower coverage; missing information does (a little).
    """
    evaluated = [d for d in dimensions if d.status == EVALUATED]
    w_eval = sum(weights[d.key] for d in evaluated)
    w_considered = sum(weights[d.key] for d in dimensions if d.status != NOT_APPLICABLE)
    if w_eval <= 0 or w_considered <= 0:
        return None
    score = sum(weights[d.key] * d.score for d in evaluated) / w_eval
    coverage = w_eval / w_considered
    rank = score * (0.7 + 0.3 * coverage)
    return MatchOutcome(round(score, 4), round(coverage, 4), round(rank, 4), dimensions, build_summary(dimensions))


def build_summary(dimensions: list[DimensionResult]) -> str:
    evaluated = sorted((d for d in dimensions if d.status == EVALUATED), key=lambda d: d.score, reverse=True)
    strengths = [d.explanation for d in evaluated if d.score >= 0.7][:2]
    gaps = [d.explanation for d in reversed(evaluated) if d.score < 0.4][:1]
    parts = strengths + gaps
    if not parts and evaluated:
        parts = [evaluated[0].explanation]
    text = " · ".join(p[0].upper() + p[1:] for p in parts if p)
    return text[:300]


def score_pair(c: CandidateData, j: JobData, weights: dict[str, float], related: dict[int, set[int]],
               today: date | None = None) -> MatchOutcome | None:
    dims = [
        score_skills(c, j, related),
        score_experience(c, j, today),
        score_education(c, j),
        score_responsibilities(c, j),
        score_preferences(c, j),
        score_career(c, j),
    ]
    return combine(dims, weights)
