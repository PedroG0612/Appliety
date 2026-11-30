from datetime import timedelta

from django.db.models import Count, Exists, F, OuterRef, Prefetch, Q, Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.generics import ListAPIView
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.core.permissions import IsCandidate, IsCompany
from apps.matching.models import MatchResult
from apps.profiles.models import CandidateSkill

from . import services
from .models import Application, Job, JobSkill, SavedJob
from .serializers import (
    CandidateApplicationSerializer, JobDetailSerializer, JobListSerializer, JobWriteSerializer,
    RecruiterApplicationDetailSerializer, RecruiterApplicationSerializer, RecruiterJobSerializer,
)

MULTI_FILTERS = {"work_arrangement": "work_arrangement", "seniority": "seniority", "category": "category", "employment_type": "employment_type"}


def _candidate(request):
    user = request.user
    return user.candidate_profile if user.is_authenticated and user.is_candidate else None


def public_jobs():
    skills = Prefetch("skills", queryset=JobSkill.objects.select_related("skill").order_by("-is_required", "id"))
    return (Job.objects.filter(status=Job.Status.PUBLISHED, company__user__is_active=True)
            .select_related("company").prefetch_related(skills))


def annotate_for_candidate(qs, profile):
    if profile is None:
        return qs
    return qs.annotate(
        is_saved=Exists(SavedJob.objects.filter(job=OuterRef("pk"), candidate=profile)),
        has_applied=Exists(Application.objects.filter(job=OuterRef("pk"), candidate=profile)),
    )


def attach_matches(jobs, profile):
    """One query for the whole page; never computes on request."""
    if profile is None or not jobs:
        return jobs
    found = {m.job_id: m for m in MatchResult.objects.filter(candidate=profile, job__in=[j.id for j in jobs])}
    for job in jobs:
        job.match_cache = found.get(job.id)
    return jobs


class JobSearchView(ListAPIView):
    """Public job search.

    Query params: q, location ("remoto" = remote jobs), work_arrangement*, seniority*, category*,
    employment_type*, posted_within (days), salary_min/salary_max (overlapping range, BRL/month),
    company, scope (all | recommended | saved — candidates),
    sort (recent | match | salary). The response adds `facets.work_arrangement` counts, computed
    with every filter except the work-arrangement one (one extra grouped query).
    """

    permission_classes = [AllowAny]
    serializer_class = JobListSerializer

    def _filtered(self, skip: str | None = None):
        p = self.request.query_params
        qs = public_jobs()
        q = p.get("q", "").strip()
        if q:
            qs = qs.filter(
                Q(title__icontains=q) | Q(description__icontains=q) | Q(company__name__icontains=q)
                | Q(skills__skill__name__iexact=q) | Q(responsibilities__icontains=q)
            ).distinct()
        location = p.get("location", "").strip()
        if location:
            if location.lower() in ("remoto", "remota", "remote"):
                qs = qs.filter(work_arrangement="REMOTO")
            else:
                place = Q(city__icontains=location) | Q(state__iexact=location)
                if p.get("include_remote") == "1":
                    place |= Q(work_arrangement="REMOTO")
                qs = qs.filter(place)
        for param, field in MULTI_FILTERS.items():
            values = [v for v in p.getlist(param) if v]
            if values and param != skip:
                qs = qs.filter(**{f"{field}__in": values})
        days = p.get("posted_within")
        if days and days.isdigit():
            qs = qs.filter(published_at__gte=timezone.now() - timedelta(days=int(days)))
        if p.get("company"):
            qs = qs.filter(company_id=p.get("company"))
        # Salary range: keep jobs whose advertised range overlaps [salary_min, salary_max].
        # Jobs without a salary are excluded only while a salary filter is active.
        low, high = p.get("salary_min", ""), p.get("salary_max", "")
        if low.isdigit():
            qs = qs.filter(Q(salary_max__gte=int(low)) | Q(salary_max__isnull=True, salary_min__gte=int(low)))
        if high.isdigit():
            qs = qs.filter(Q(salary_min__lte=int(high)) | Q(salary_min__isnull=True, salary_max__lte=int(high)))
        profile = _candidate(self.request)
        scope = p.get("scope")
        if profile and scope == "saved":
            qs = qs.filter(saved_by__candidate=profile)
        elif profile and scope == "recommended":
            from apps.matching.models import MatchingConfig

            config = MatchingConfig.current()
            qs = qs.filter(Exists(MatchResult.objects.filter(
                job=OuterRef("pk"), candidate=profile, score__gte=config.min_score_to_recommend,
                coverage__gte=config.min_coverage_to_recommend)))
        return qs

    def get_queryset(self):
        p = self.request.query_params
        profile = _candidate(self.request)
        qs = annotate_for_candidate(self._filtered(), profile)
        sort = p.get("sort")
        if profile and sort == "match":
            rank = MatchResult.objects.filter(job=OuterRef("pk"), candidate=profile).values("rank_score")[:1]
            return qs.annotate(rank=Subquery(rank)).order_by(F("rank").desc(nulls_last=True), "-published_at")
        if sort == "salary":
            return qs.order_by(F("salary_max").desc(nulls_last=True), "-published_at")
        return qs.order_by("-published_at", "-id")

    def list(self, request, *args, **kwargs):
        page = self.paginate_queryset(self.get_queryset())
        attach_matches(page, _candidate(request))
        response = self.get_paginated_response(self.get_serializer(page, many=True).data)
        counts = (self._filtered(skip="work_arrangement").order_by().values("work_arrangement")
                  .annotate(n=Count("id", distinct=True)))
        response.data["facets"] = {"work_arrangement": {row["work_arrangement"]: row["n"] for row in counts}}
        return response


@api_view(["GET"])
@permission_classes([AllowAny])
def featured_jobs(request):
    jobs = list(public_jobs().order_by("-published_at")[:4])
    return Response(JobListSerializer(jobs, many=True).data)


@api_view(["GET"])
@permission_classes([AllowAny])
def job_detail(request, pk: int):
    qs = Job.objects.select_related("company__user").prefetch_related(Prefetch("skills", queryset=JobSkill.objects.select_related("skill")))
    job = get_object_or_404(qs, pk=pk)
    user = request.user
    is_owner = user.is_authenticated and user.is_company and job.company.user_id == user.id
    is_admin = user.is_authenticated and user.is_platform_admin
    if job.status != Job.Status.PUBLISHED and not (is_owner or is_admin):
        # Candidates who applied can still read closed jobs.
        profile = _candidate(request)
        if not (profile and job.applications.filter(candidate=profile).exists() and job.status == Job.Status.CLOSED):
            return Response({"detail": "Vaga não encontrada ou encerrada."}, status=404)
    profile = _candidate(request)
    if profile:
        job.is_saved = SavedJob.objects.filter(job=job, candidate=profile).exists()
        job.has_applied = Application.objects.filter(job=job, candidate=profile).exists()
        job.match_cache = MatchResult.objects.filter(job=job, candidate=profile).first()
    return Response(JobDetailSerializer(job).data)


@api_view(["POST", "DELETE"])
@permission_classes([IsCandidate])
def save_job(request, pk: int):
    job = get_object_or_404(Job, pk=pk)
    profile = request.user.candidate_profile
    if request.method == "DELETE":
        SavedJob.objects.filter(job=job, candidate=profile).delete()
        return Response({"is_saved": False})
    if job.status != Job.Status.PUBLISHED:
        return Response({"detail": "Esta vaga não está disponível."}, status=400)
    SavedJob.objects.get_or_create(job=job, candidate=profile)
    return Response({"is_saved": True})


class SavedJobsView(ListAPIView):
    permission_classes = [IsCandidate]
    serializer_class = JobListSerializer

    def get_queryset(self):
        profile = self.request.user.candidate_profile
        qs = public_jobs().filter(saved_by__candidate=profile).order_by("-saved_by__created_at")
        return annotate_for_candidate(qs, profile)

    def list(self, request, *args, **kwargs):
        page = self.paginate_queryset(self.get_queryset())
        attach_matches(page, request.user.candidate_profile)
        return self.get_paginated_response(self.get_serializer(page, many=True).data)


@api_view(["POST"])
@permission_classes([IsCandidate])
def apply_to_job(request, pk: int):
    job = get_object_or_404(Job.objects.select_related("company__user"), pk=pk)
    cover = str(request.data.get("cover_letter", ""))[:3000]
    application = services.apply(job, request.user.candidate_profile, cover)
    return Response({"id": application.id, "status": application.status}, status=status.HTTP_201_CREATED)


# -- candidate applications ------------------------------------------------------
def _candidate_apps(profile):
    return (Application.objects.filter(candidate=profile)
            .select_related("job__company").prefetch_related("history"))


class MyApplicationsView(ListAPIView):
    permission_classes = [IsCandidate]
    serializer_class = CandidateApplicationSerializer

    def get_queryset(self):
        qs = _candidate_apps(self.request.user.candidate_profile)
        st = self.request.query_params.get("status")
        if st == "active":
            qs = qs.exclude(status__in=Application.FINAL_STATUSES)
        elif st == "closed":
            qs = qs.filter(status__in=Application.FINAL_STATUSES)
        return qs


@api_view(["POST"])
@permission_classes([IsCandidate])
def withdraw_application(request, pk: int):
    application = get_object_or_404(_candidate_apps(request.user.candidate_profile), pk=pk)
    services.withdraw(application, request.user)
    return Response(CandidateApplicationSerializer(_candidate_apps(request.user.candidate_profile).get(pk=pk)).data)


# -- recruiter ---------------------------------------------------------------------
def _recruiter_jobs(user):
    return (Job.objects.filter(company__user=user).select_related("company")
            .prefetch_related(Prefetch("skills", queryset=JobSkill.objects.select_related("skill")))
            .annotate(applications_count=Count("applications", distinct=True),
                      new_applications_count=Count("applications", filter=Q(applications__status=Application.Status.SUBMITTED), distinct=True)))


@api_view(["GET", "POST"])
@permission_classes([IsCompany])
def recruiter_jobs(request):
    if request.method == "POST":
        s = JobWriteSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        skills = s.validated_data.pop("skills", [])
        job = services.save_job(request.user.company_profile, s.validated_data, skills)
        if request.data.get("publish"):
            services.publish_job(job)
        return Response(RecruiterJobSerializer(_recruiter_jobs(request.user).get(pk=job.pk)).data, status=201)
    qs = _recruiter_jobs(request.user).order_by("-created_at")
    st = request.query_params.get("status")
    if st:
        qs = qs.filter(status=st)
    return Response(RecruiterJobSerializer(qs, many=True).data)


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([IsCompany])
def recruiter_job_detail(request, pk: int):
    job = get_object_or_404(_recruiter_jobs(request.user), pk=pk)
    if request.method == "DELETE":
        if job.applications_count:
            return Response({"detail": "Vagas com candidaturas não podem ser excluídas; encerre a vaga."}, status=400)
        job.delete()
        return Response(status=204)
    if request.method == "PATCH":
        s = JobWriteSerializer(job, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        skills = s.validated_data.pop("skills", None)
        services.save_job(job.company, s.validated_data, skills, instance=job)
        job = _recruiter_jobs(request.user).get(pk=pk)
    return Response(RecruiterJobSerializer(job).data)


@api_view(["POST"])
@permission_classes([IsCompany])
def recruiter_job_action(request, pk: int, action: str):
    job = get_object_or_404(Job.objects.select_related("company__user"), pk=pk, company__user=request.user)
    if action == "publish":
        services.publish_job(job)
    elif action == "close":
        services.close_job(job)
    else:
        return Response({"detail": "Ação inválida."}, status=400)
    return Response(RecruiterJobSerializer(_recruiter_jobs(request.user).get(pk=pk)).data)


def _recruiter_apps(user):
    return (Application.objects.filter(job__company__user=user)
            .select_related("job", "candidate__user")
            .prefetch_related(Prefetch("candidate__skills", queryset=CandidateSkill.objects.select_related("skill")), "history"))


def _attach_app_matches(apps):
    pairs = MatchResult.objects.filter(
        Q(*[Q(candidate_id=a.candidate_id, job_id=a.job_id) for a in apps], _connector=Q.OR)
    ) if apps else []
    found = {(m.candidate_id, m.job_id): m for m in pairs}
    for a in apps:
        a.match_cache = found.get((a.candidate_id, a.job_id))
    return apps


class RecruiterApplicationsView(ListAPIView):
    permission_classes = [IsCompany]
    serializer_class = RecruiterApplicationSerializer

    def get_queryset(self):
        p = self.request.query_params
        qs = _recruiter_apps(self.request.user)
        if p.get("job"):
            qs = qs.filter(job_id=p["job"])
        if p.get("status"):
            qs = qs.filter(status__in=p.getlist("status"))
        if p.get("q"):
            q = p["q"].strip()
            qs = qs.filter(Q(candidate__full_name__icontains=q) | Q(candidate__headline__icontains=q)
                           | Q(candidate__skills__skill__name__iexact=q)).distinct()
        if p.get("skill"):
            qs = qs.filter(candidate__skills__skill__name__iexact=p["skill"]).distinct()
        if p.get("sort") == "match":
            score = MatchResult.objects.filter(candidate=OuterRef("candidate"), job=OuterRef("job")).values("rank_score")[:1]
            return qs.annotate(rank=Subquery(score)).order_by("-rank", "-created_at")
        return qs.order_by("-created_at")

    def list(self, request, *args, **kwargs):
        page = self.paginate_queryset(self.get_queryset())
        _attach_app_matches(page)
        return self.get_paginated_response(self.get_serializer(page, many=True).data)


@api_view(["GET", "PATCH"])
@permission_classes([IsCompany])
def recruiter_application_detail(request, pk: int):
    application = get_object_or_404(_recruiter_apps(request.user), pk=pk)
    if request.method == "PATCH":
        services.change_status(application, str(request.data.get("status", "")), request.user, str(request.data.get("note", "")))
        application = _recruiter_apps(request.user).get(pk=pk)
    _attach_app_matches([application])
    return Response(RecruiterApplicationDetailSerializer(application).data)


@api_view(["GET"])
@permission_classes([IsCompany])
def recruiter_stats(request):
    jobs = Job.objects.filter(company__user=request.user)
    apps = Application.objects.filter(job__company__user=request.user)
    by_status = dict(apps.values_list("status").annotate(n=Count("id")))
    week = timezone.now() - timedelta(days=7)
    return Response({
        "jobs": {s: jobs.filter(status=s).count() for s in Job.Status.values},
        "applications_total": apps.count(),
        "applications_last_7_days": apps.filter(created_at__gte=week).count(),
        "applications_by_status": {s: by_status.get(s, 0) for s in Application.Status.values},
        "recommended_candidates": MatchResult.objects.filter(
            job__company__user=request.user, job__status=Job.Status.PUBLISHED, rank_score__gte=0.6, coverage__gte=0.45,
            candidate__open_to_recommendations=True, candidate__user__is_active=True,
        ).exclude(candidate__visibility="PRIVADO").values("candidate").distinct().count(),
    })
