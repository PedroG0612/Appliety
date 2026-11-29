from django.db.models import Exists, OuterRef, Prefetch
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.core.permissions import IsCandidate, IsCompany
from apps.jobs.models import Application, Job, JobSkill, SavedJob
from apps.jobs.serializers import JobListSerializer
from apps.profiles.models import CandidateSkill
from apps.profiles.serializers import CandidateSummarySerializer

from .engine import visible_to_companies_q
from .models import MatchingConfig, MatchingTask, MatchResult
from .scoring import ExperienceItem, total_years


def _limit(request, default=10, maximum=50):
    try:
        return max(1, min(maximum, int(request.query_params.get("limit", default))))
    except ValueError:
        return default


@api_view(["GET"])
@permission_classes([IsCandidate])
def job_recommendations(request):
    """Ranked jobs for the logged-in candidate (already computed in the background)."""
    profile = request.user.candidate_profile
    config = MatchingConfig.current()
    results = list(
        MatchResult.objects.filter(candidate=profile, job__status=Job.Status.PUBLISHED, score__gte=config.min_score_to_recommend,
                                   coverage__gte=config.min_coverage_to_recommend)
        .exclude(job__applications__candidate=profile)
        .select_related("job__company")
        .prefetch_related(Prefetch("job__skills", queryset=JobSkill.objects.select_related("skill").order_by("-is_required", "id")))
        .order_by("-rank_score")[: _limit(request)]
    )
    saved = set(SavedJob.objects.filter(candidate=profile, job__in=[r.job_id for r in results]).values_list("job_id", flat=True))
    jobs = []
    for r in results:
        job = r.job
        job.match_cache = r
        job.is_saved = job.id in saved
        job.has_applied = False
        jobs.append(job)
    data = JobListSerializer(jobs, many=True).data
    for item, r in zip(data, results):
        item["match"] = {"score": r.score, "coverage": r.coverage, "summary": r.summary, "breakdown": r.breakdown}
    pending = MatchingTask.objects.filter(kind=MatchingTask.Kind.CANDIDATE, object_id=profile.id).exists()
    return Response({"results": data, "updating": pending})


def _experience_summary(profile) -> str:
    exps = list(profile.experiences.all())
    if not exps:
        return "Sem experiências cadastradas"
    years = total_years([ExperienceItem(e.title, e.start_date, None if e.is_current else e.end_date) for e in exps])
    latest = exps[0]
    return f"{latest.title} em {latest.company_name} · {years:g} ano(s) de experiência"


@api_view(["GET"])
@permission_classes([IsCompany])
def candidate_recommendations(request, job_id: int):
    """Ranked candidates for one of the company's own jobs. Only opted-in, non-private profiles."""
    job = get_object_or_404(Job, pk=job_id, company__user=request.user)
    config = MatchingConfig.current()
    qs = (
        MatchResult.objects.filter(job=job, score__gte=config.min_score_to_recommend, coverage__gte=config.min_coverage_to_recommend)
        .filter(visible_to_companies_q())
        .select_related("candidate__user")
        .prefetch_related(
            Prefetch("candidate__skills", queryset=CandidateSkill.objects.select_related("skill")),
            "candidate__experiences",
        )
        .annotate(has_applied=Exists(Application.objects.filter(job=job, candidate=OuterRef("candidate"))))
        .order_by("-rank_score")
    )
    results = list(qs[: _limit(request, 20, 100)])
    matched_skill_names = set()
    for r in results:
        for d in r.breakdown.get("dimensions", []):
            if d["key"] == "skills":
                matched_skill_names |= set(d.get("details", {}).get("matched", []))
    payload = []
    for r in results:
        skills = [cs.skill.name for cs in r.candidate.skills.all()]
        relevant = [s for s in skills if s in matched_skill_names] + [s for s in skills if s not in matched_skill_names]
        payload.append({
            "candidate": CandidateSummarySerializer(r.candidate).data,
            "skills": relevant[:8],
            "experience_summary": _experience_summary(r.candidate),
            "has_applied": r.has_applied,
            "match": {"score": r.score, "coverage": r.coverage, "summary": r.summary, "breakdown": r.breakdown},
        })
    pending = MatchingTask.objects.filter(kind=MatchingTask.Kind.JOB, object_id=job.id).exists()
    return Response({"job": {"id": job.id, "title": job.title, "status": job.status}, "results": payload, "updating": pending})


@api_view(["GET"])
def matching_info(request):
    """Weights and method shown to users (transparency)."""
    from django.conf import settings

    from .models import JobEmbedding
    from .scoring import ALGORITHM_VERSION, LABELS

    config = MatchingConfig.current()
    latest = JobEmbedding.objects.order_by("-updated_at").values_list("model_name", flat=True).first()

    weights = config.normalized_weights()
    return Response({
        "algorithm_version": ALGORITHM_VERSION,
        "embedding_model": latest or settings.MATCHING_EMBEDDING_MODEL,
        "min_score_to_recommend": config.min_score_to_recommend,
        "min_coverage_to_recommend": config.min_coverage_to_recommend,
        "dimensions": [{"key": k, "label": LABELS[k], "weight": round(w, 4)} for k, w in weights.items()],
    })
