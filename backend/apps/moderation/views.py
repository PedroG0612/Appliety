from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Count, Q
from django.db.models.functions import TruncDate
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.generics import ListAPIView
from rest_framework.response import Response

from apps.companies.models import CompanyProfile, CompanyVerification, VerificationStatus
from apps.companies.serializers import AdminVerificationSerializer
from apps.companies.verification import admin_decide, format_cnpj
from apps.core.exceptions import ServiceError
from apps.core.permissions import IsPlatformAdmin
from apps.jobs.models import Application, Job
from apps.matching.engine import rebuild_all
from apps.matching.models import DEFAULT_WEIGHTS, MatchingConfig
from apps.notifications.models import Notification
from apps.notifications.services import notify
from apps.social.models import Comment, Post

from . import exports
from .models import AdminActionLog, Report

User = get_user_model()


def suspend(user, reason: str) -> None:
    """Deactivate the account and end its active sessions immediately."""
    from django.contrib.sessions.models import Session

    from apps.matching.engine import enqueue
    from apps.matching.models import MatchingTask

    user.is_active, user.suspended_reason = False, reason[:300]
    user.save(update_fields=["is_active", "suspended_reason"])
    for s in Session.objects.filter(expire_date__gte=timezone.now()):
        if s.get_decoded().get("_auth_user_id") == str(user.pk):
            s.delete()
    if user.is_candidate:
        enqueue(MatchingTask.Kind.CANDIDATE, user.candidate_profile.id, "conta suspensa")


def log(admin, action, target_type, target_id=None, note=""):
    AdminActionLog.objects.create(admin=admin, action=action, target_type=target_type, target_id=target_id, note=note[:500])


# -- reports by users -----------------------------------------------------------
class ReportCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Report
        fields = ["target_type", "target_id", "reason", "details"]

    def validate(self, attrs):
        model = {"POST": Post, "COMMENT": Comment, "JOB": Job, "USER": User}[attrs["target_type"]]
        if not model.objects.filter(pk=attrs["target_id"]).exists():
            raise serializers.ValidationError("Conteúdo não encontrado.")
        return attrs


@api_view(["POST"])
def create_report(request):
    s = ReportCreateSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    if Report.objects.filter(reporter=request.user, status=Report.Status.OPEN, target_type=s.validated_data["target_type"],
                             target_id=s.validated_data["target_id"]).exists():
        raise ServiceError("Você já denunciou este conteúdo. Nossa equipe vai analisar.", http_status=409)
    s.save(reporter=request.user)
    return Response({"detail": "Denúncia enviada. Obrigado por ajudar a manter a comunidade segura."}, status=201)


# -- dashboard ------------------------------------------------------------------------
@api_view(["GET"])
@permission_classes([IsPlatformAdmin])
def stats(request):
    since = timezone.now() - timedelta(days=30)
    signups = (User.objects.filter(date_joined__gte=since).annotate(day=TruncDate("date_joined"))
               .values("day").annotate(n=Count("id")).order_by("day"))
    return Response({
        "users": {r: User.objects.filter(role=r).count() for r in User.Role.values},
        "suspended_users": User.objects.filter(is_active=False).count(),
        "companies_by_verification": dict(CompanyProfile.objects.values_list("verification_status").annotate(n=Count("id"))),
        "jobs_by_status": dict(Job.objects.values_list("status").annotate(n=Count("id"))),
        "applications_by_status": dict(Application.objects.values_list("status").annotate(n=Count("id"))),
        "posts": Post.objects.count(),
        "open_reports": Report.objects.filter(status=Report.Status.OPEN).count(),
        "pending_verifications": CompanyVerification.objects.exclude(status__in=[VerificationStatus.APPROVED, VerificationStatus.REJECTED]).count(),
        "signups_last_30_days": [{"day": r["day"], "count": r["n"]} for r in signups],
    })


# -- users --------------------------------------------------------------------------
def _user_row(u):
    return {"id": u.id, "email": u.email, "role": u.role, "name": u.display_name, "is_active": u.is_active,
            "email_verified": u.email_verified, "date_joined": u.date_joined, "is_demo": u.is_demo,
            "suspended_reason": u.suspended_reason, "last_login": u.last_login}


class AdminUsersView(ListAPIView):
    permission_classes = [IsPlatformAdmin]

    def get_queryset(self):
        p = self.request.query_params
        qs = User.objects.select_related("candidate_profile", "company_profile").order_by("-date_joined")
        if p.get("role"):
            qs = qs.filter(role=p["role"])
        if p.get("active") in ("0", "1"):
            qs = qs.filter(is_active=p["active"] == "1")
        if p.get("q"):
            q = p["q"].strip()
            qs = qs.filter(Q(email__icontains=q) | Q(candidate_profile__full_name__icontains=q) | Q(company_profile__name__icontains=q))
        return qs

    def list(self, request, *args, **kwargs):
        page = self.paginate_queryset(self.get_queryset())
        return self.get_paginated_response([_user_row(u) for u in page])


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def user_action(request, pk: int, action: str):
    user = get_object_or_404(User, pk=pk)
    if user.is_platform_admin:
        raise ServiceError("Administradores não podem ser suspensos por aqui.")
    reason = str(request.data.get("reason", "")).strip()
    if action == "suspend":
        if not reason:
            raise ServiceError("Informe o motivo da suspensão.")
        suspend(user, reason)
    elif action == "reactivate":
        user.is_active, user.suspended_reason = True, ""
        user.save(update_fields=["is_active", "suspended_reason"])
        if user.is_candidate:
            from apps.matching.engine import enqueue
            from apps.matching.models import MatchingTask

            enqueue(MatchingTask.Kind.CANDIDATE, user.candidate_profile.id, "conta reativada")
    else:
        return Response({"detail": "Ação inválida."}, status=400)
    log(request.user, f"user_{action}", "USER", user.id, reason)
    return Response(_user_row(user))


# -- verifications --------------------------------------------------------------------
def _verifications():
    return CompanyVerification.objects.select_related("company__user").prefetch_related("documents", "reviews__actor")


@api_view(["GET"])
@permission_classes([IsPlatformAdmin])
def verifications(request):
    qs = _verifications().order_by("-submitted_at")
    st = request.query_params.get("status")
    if st == "queue":
        qs = qs.filter(status__in=[VerificationStatus.PENDING, VerificationStatus.IN_REVIEW, VerificationStatus.NEEDS_DOCUMENTS])
    elif st:
        qs = qs.filter(status=st)
    return Response([{
        "id": v.id, "company_id": v.company_id, "company_name": v.company.name, "legal_name": v.company.legal_name,
        "cnpj": format_cnpj(v.company.cnpj), "status": v.status, "status_label": v.get_status_display(),
        "api_status": v.api_status, "submitted_at": v.submitted_at, "documents_count": len(v.documents.all()),
        "is_demo": v.company.is_demo,
    } for v in qs[:300]])


@api_view(["GET"])
@permission_classes([IsPlatformAdmin])
def verification_detail(request, pk: int):
    return Response(AdminVerificationSerializer(get_object_or_404(_verifications(), pk=pk), context={"admin_view": True}).data)


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def verification_decide(request, pk: int):
    v = get_object_or_404(_verifications(), pk=pk)
    action = str(request.data.get("action", ""))
    admin_decide(v, request.user, action, str(request.data.get("reason", "")))
    log(request.user, f"verification_{action}", "COMPANY", v.company_id, str(request.data.get("reason", "")))
    return Response(AdminVerificationSerializer(_verifications().get(pk=pk), context={"admin_view": True}).data)


# -- jobs and applications --------------------------------------------------------------
@api_view(["GET"])
@permission_classes([IsPlatformAdmin])
def admin_jobs(request):
    qs = Job.objects.select_related("company").annotate(n_apps=Count("applications")).order_by("-created_at")
    p = request.query_params
    if p.get("status"):
        qs = qs.filter(status=p["status"])
    if p.get("q"):
        qs = qs.filter(Q(title__icontains=p["q"]) | Q(company__name__icontains=p["q"]))
    return Response([{
        "id": j.id, "title": j.title, "company": j.company.name, "company_id": j.company_id, "status": j.status,
        "status_label": j.get_status_display(), "published_at": j.published_at, "applications": j.n_apps,
        "moderation_note": j.moderation_note,
    } for j in qs[:300]])


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def admin_job_action(request, pk: int, action: str):
    job = get_object_or_404(Job.objects.select_related("company__user"), pk=pk)
    reason = str(request.data.get("reason", "")).strip()
    if action == "remove":
        if not reason:
            raise ServiceError("Informe o motivo da remoção.")
        job.status, job.moderation_note = Job.Status.REMOVED, reason[:300]
        notify(job.company.user, Notification.Type.MODERATION, "Vaga removida pela moderação", f"\"{job.title}\": {reason}", "/recrutamento")
    elif action == "restore":
        if job.status != Job.Status.REMOVED:
            raise ServiceError("A vaga não está removida.")
        job.status, job.moderation_note = Job.Status.CLOSED, ""
    else:
        return Response({"detail": "Ação inválida."}, status=400)
    job.save(update_fields=["status", "moderation_note", "updated_at"])
    log(request.user, f"job_{action}", "JOB", job.id, reason)
    return Response({"id": job.id, "status": job.status})


@api_view(["GET"])
@permission_classes([IsPlatformAdmin])
def admin_applications(request):
    qs = Application.objects.select_related("job__company", "candidate").order_by("-created_at")
    if request.query_params.get("status"):
        qs = qs.filter(status=request.query_params["status"])
    return Response([{
        "id": a.id, "job": a.job.title, "company": a.job.company.name, "candidate": a.candidate.full_name,
        "status": a.status, "status_label": a.get_status_display(), "created_at": a.created_at,
    } for a in qs[:300]])


# -- reports / moderation -------------------------------------------------------------
def _target_summary(r: Report) -> dict:
    if r.target_type == "POST":
        obj = Post.objects.select_related("author").filter(pk=r.target_id).first()
        return {"exists": bool(obj), "text": obj.content[:300] if obj else "", "author": obj.author.display_name if obj else "",
                "hidden": obj.is_hidden if obj else None, "author_id": obj.author_id if obj else None}
    if r.target_type == "COMMENT":
        obj = Comment.objects.select_related("author").filter(pk=r.target_id).first()
        return {"exists": bool(obj), "text": obj.content[:300] if obj else "", "author": obj.author.display_name if obj else "",
                "hidden": obj.is_hidden if obj else None, "author_id": obj.author_id if obj else None}
    if r.target_type == "JOB":
        obj = Job.objects.select_related("company").filter(pk=r.target_id).first()
        return {"exists": bool(obj), "text": obj.title if obj else "", "author": obj.company.name if obj else "",
                "hidden": obj.status == Job.Status.REMOVED if obj else None, "author_id": obj.company.user_id if obj else None}
    obj = User.objects.filter(pk=r.target_id).first()
    return {"exists": bool(obj), "text": obj.display_name if obj else "", "author": obj.email if obj else "",
            "hidden": (not obj.is_active) if obj else None, "author_id": obj.id if obj else None}


@api_view(["GET"])
@permission_classes([IsPlatformAdmin])
def reports(request):
    qs = Report.objects.select_related("reporter", "reviewed_by").order_by("-created_at")
    if request.query_params.get("status"):
        qs = qs.filter(status=request.query_params["status"])
    return Response([{
        "id": r.id, "target_type": r.target_type, "target_id": r.target_id, "reason": r.reason,
        "reason_label": r.get_reason_display(), "details": r.details, "status": r.status, "created_at": r.created_at,
        "reporter": r.reporter.email if r.reporter else None, "reviewed_by": r.reviewed_by.email if r.reviewed_by else None,
        "reviewed_at": r.reviewed_at, "resolution_note": r.resolution_note, "action_taken": r.action_taken,
        "target": _target_summary(r),
    } for r in qs[:300]])


@api_view(["POST"])
@permission_classes([IsPlatformAdmin])
def resolve_report(request, pk: int):
    report = get_object_or_404(Report, pk=pk)
    if report.status != Report.Status.OPEN:
        raise ServiceError("Esta denúncia já foi tratada.")
    action = str(request.data.get("action", ""))
    note = str(request.data.get("note", "")).strip()
    with transaction.atomic():
        if action == "hide_content":
            if report.target_type == "POST":
                Post.objects.filter(pk=report.target_id).update(is_hidden=True)
            elif report.target_type == "COMMENT":
                Comment.objects.filter(pk=report.target_id).update(is_hidden=True)
            elif report.target_type == "JOB":
                Job.objects.filter(pk=report.target_id).update(status=Job.Status.REMOVED, moderation_note=note[:300] or "Removida após denúncia")
            else:
                raise ServiceError("Para usuários, use a ação de suspensão.")
            report.status = Report.Status.RESOLVED
        elif action == "suspend_user":
            author_id = _target_summary(report).get("author_id")
            target = User.objects.filter(pk=author_id).first()
            if target is None or target.is_platform_admin:
                raise ServiceError("Usuário não encontrado.")
            suspend(target, note or "Suspenso após denúncia")
            report.status = Report.Status.RESOLVED
        elif action == "dismiss":
            report.status = Report.Status.DISMISSED
        else:
            raise ServiceError("Ação inválida.")
        report.action_taken, report.resolution_note = action, note[:500]
        report.reviewed_by, report.reviewed_at = request.user, timezone.now()
        report.save()
        # Close duplicate open reports for the same target with the same outcome.
        Report.objects.filter(target_type=report.target_type, target_id=report.target_id, status=Report.Status.OPEN).update(
            status=report.status, action_taken=action, resolution_note=note[:500], reviewed_by=request.user, reviewed_at=timezone.now())
        log(request.user, f"report_{action}", report.target_type, report.target_id, note)
    return Response({"id": report.id, "status": report.status})


@api_view(["GET"])
@permission_classes([IsPlatformAdmin])
def activity(request):
    logs = AdminActionLog.objects.select_related("admin").order_by("-created_at")[:100]
    return Response([{"id": a.id, "admin": a.admin.email if a.admin else None, "action": a.action, "target_type": a.target_type,
                      "target_id": a.target_id, "note": a.note, "created_at": a.created_at} for a in logs])


# -- matching configuration -------------------------------------------------------------
@api_view(["GET", "PUT"])
@permission_classes([IsPlatformAdmin])
def matching_config(request):
    config = MatchingConfig.current()
    if request.method == "PUT":
        weights = request.data.get("weights", {})
        if set(weights) != set(DEFAULT_WEIGHTS) or any(not isinstance(v, (int, float)) or v < 0 for v in weights.values()):
            raise ServiceError("Informe um peso não negativo para cada uma das seis dimensões.")
        if sum(weights.values()) <= 0:
            raise ServiceError("A soma dos pesos deve ser maior que zero.")
        min_score = float(request.data.get("min_score_to_recommend", config.min_score_to_recommend))
        min_coverage = float(request.data.get("min_coverage_to_recommend", config.min_coverage_to_recommend))
        if not (0 <= min_score <= 1 and 0 <= min_coverage <= 1):
            raise ServiceError("Os mínimos para recomendar devem estar entre 0 e 1.")
        config.weights, config.min_score_to_recommend, config.updated_by = weights, min_score, request.user
        config.min_coverage_to_recommend = min_coverage
        config.save()
        rebuild_all()
        log(request.user, "matching_weights_updated", "MATCHING", None, str(config.normalized_weights()))
    return Response({"weights": config.normalized_weights(), "defaults": DEFAULT_WEIGHTS,
                     "min_score_to_recommend": config.min_score_to_recommend,
                     "min_coverage_to_recommend": config.min_coverage_to_recommend, "updated_at": config.updated_at})


# -- exports ------------------------------------------------------------------------------
def _dataset(name: str):
    if name == "usuarios":
        qs = User.objects.select_related("candidate_profile", "company_profile").order_by("id")
        return "Usuários", ["ID", "Nome", "E-mail", "Perfil", "Ativo", "E-mail confirmado", "Cadastro", "Demo"], [
            [u.id, u.display_name, u.email, u.get_role_display(), u.is_active, u.email_verified, u.date_joined, u.is_demo] for u in qs]
    if name == "empresas":
        qs = CompanyProfile.objects.select_related("user").order_by("id")
        return "Empresas", ["ID", "Nome", "Razão social", "CNPJ", "Cidade/UF", "Verificação", "Verificada em", "Demo"], [
            [c.id, c.name, c.legal_name, format_cnpj(c.cnpj), c.location, c.get_verification_status_display(), c.verified_at, c.is_demo] for c in qs]
    if name == "vagas":
        qs = Job.objects.select_related("company").annotate(n=Count("applications")).order_by("-created_at")
        return "Vagas", ["ID", "Título", "Empresa", "Status", "Modelo", "Senioridade", "Publicada em", "Candidaturas"], [
            [j.id, j.title, j.company.name, j.get_status_display(), j.get_work_arrangement_display(), j.get_seniority_display(), j.published_at, j.n] for j in qs]
    if name == "candidaturas":
        qs = Application.objects.select_related("job__company", "candidate").order_by("-created_at")
        return "Candidaturas", ["ID", "Candidato", "Vaga", "Empresa", "Status", "Enviada em", "Atualizada em"], [
            [a.id, a.candidate.full_name, a.job.title, a.job.company.name, a.get_status_display(), a.created_at, a.updated_at] for a in qs]
    if name == "denuncias":
        qs = Report.objects.select_related("reporter", "reviewed_by").order_by("-created_at")
        return "Denúncias", ["ID", "Tipo", "Alvo", "Motivo", "Status", "Denunciante", "Criada em", "Analisada por", "Ação"], [
            [r.id, r.get_target_type_display(), r.target_id, r.get_reason_display(), r.get_status_display(),
             r.reporter.email if r.reporter else "", r.created_at, r.reviewed_by.email if r.reviewed_by else "", r.action_taken] for r in qs]
    if name == "verificacoes":
        qs = CompanyVerification.objects.select_related("company").order_by("-submitted_at")
        return "Verificações", ["Empresa", "CNPJ", "Status", "BrasilAPI", "Enviada em", "Resumo automático"], [
            [v.company.name, format_cnpj(v.company.cnpj), v.get_status_display(), v.get_api_status_display(), v.submitted_at, v.automated_summary] for v in qs]
    return None


@api_view(["GET"])
@permission_classes([IsPlatformAdmin])
def export(request, dataset: str, fmt: str):
    result = _dataset(dataset)
    if result is None or fmt not in ("pdf", "xlsx"):
        return Response({"detail": "Exportação não encontrada."}, status=404)
    title, headers, rows = result
    if fmt == "pdf":
        content, mime = exports.to_pdf(title, headers, rows), "application/pdf"
    else:
        content, mime = exports.to_xlsx(title, headers, rows), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    log(request.user, f"export_{dataset}_{fmt}", "EXPORT", None, f"{len(rows)} linhas")
    stamp = timezone.localtime().strftime("%Y%m%d-%H%M")
    response = HttpResponse(content, content_type=mime)
    response["Content-Disposition"] = f'attachment; filename="appliety-{dataset}-{stamp}.{fmt}"'
    return response
