from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.companies.models import VerificationStatus
from apps.core.exceptions import ServiceError
from apps.core.skills import resolve_skill
from apps.notifications.models import Notification
from apps.notifications.services import notify

from .models import Application, ApplicationStatusHistory, Job, JobSkill


@transaction.atomic
def save_job(company, data: dict, skills: list[dict] | None, instance: Job | None = None) -> Job:
    job = instance or Job(company=company)
    if instance and instance.status == Job.Status.REMOVED:
        raise ServiceError("Esta vaga foi removida pela moderação e não pode ser editada.")
    for key, value in data.items():
        setattr(job, key, value)
    job.save()
    if skills is not None:
        rows = {}
        for item in skills[:40]:
            skill = resolve_skill(item["name"])
            rows[skill.id] = JobSkill(job=job, skill=skill, is_required=item.get("is_required", True))
        JobSkill.objects.filter(job=job).delete()
        JobSkill.objects.bulk_create(rows.values())
        job.save(update_fields=["updated_at"])  # one recompute after requirements changed
    return job


def publish_job(job: Job) -> Job:
    company = job.company
    if company.verification_status == VerificationStatus.REJECTED:
        raise ServiceError("Empresas com verificação rejeitada não podem publicar vagas.", http_status=403)
    if not company.user.email_verified:
        raise ServiceError("Confirme o e-mail da conta antes de publicar vagas.", code="email_not_verified", http_status=403)
    if job.status == Job.Status.REMOVED:
        raise ServiceError("Esta vaga foi removida pela moderação.")
    if not job.skills.exists():
        raise ServiceError("Adicione ao menos uma habilidade antes de publicar.")
    job.status = Job.Status.PUBLISHED
    job.published_at = job.published_at or timezone.now()
    job.save(update_fields=["status", "published_at", "updated_at"])
    return job


def close_job(job: Job) -> Job:
    if job.status != Job.Status.PUBLISHED:
        raise ServiceError("Apenas vagas publicadas podem ser encerradas.")
    job.status = Job.Status.CLOSED
    job.save(update_fields=["status", "updated_at"])
    return job


@transaction.atomic
def apply(job: Job, candidate, cover_letter: str = "") -> Application:
    from apps.matching.models import MatchResult

    if job.status != Job.Status.PUBLISHED:
        raise ServiceError("Esta vaga não está recebendo candidaturas.")
    if not candidate.user.email_verified:
        raise ServiceError("Confirme seu e-mail para se candidatar.", code="email_not_verified", http_status=403)
    if Application.objects.filter(job=job, candidate=candidate).exists():
        raise ServiceError("Você já se candidatou a esta vaga.", code="duplicate_application", http_status=409)
    match = MatchResult.objects.filter(job=job, candidate=candidate).values_list("score", flat=True).first()
    try:
        with transaction.atomic():
            application = Application.objects.create(
                job=job, candidate=candidate, cover_letter=cover_letter.strip(),
                cv_path=candidate.cv_path, cv_filename=candidate.cv_filename, match_score=match,
            )
    except IntegrityError as exc:  # concurrent double submit
        raise ServiceError("Você já se candidatou a esta vaga.", code="duplicate_application", http_status=409) from exc
    ApplicationStatusHistory.objects.create(application=application, to_status=application.status, changed_by=candidate.user)
    notify(job.company.user, Notification.Type.APPLICATION_RECEIVED, "Nova candidatura",
           f"{candidate.full_name} se candidatou para \"{job.title}\".", f"/recrutamento/candidaturas/{application.id}",
           actor=candidate.user)
    return application


STATUS_MESSAGES = {
    Application.Status.UNDER_REVIEW: "Sua candidatura está em análise.",
    Application.Status.IN_PROGRESS: "Sua candidatura avançou no processo seletivo.",
    Application.Status.INTERVIEW: "Você foi selecionado(a) para entrevista!",
    Application.Status.ACCEPTED: "Parabéns! Sua candidatura foi aceita.",
    Application.Status.REJECTED: "A empresa encerrou sua participação neste processo.",
}


@transaction.atomic
def change_status(application: Application, new_status: str, by_user, note: str = "") -> Application:
    """Only the company that owns the job may move an application (checked by the caller too)."""
    if not by_user.is_company or application.job.company.user_id != by_user.id:
        raise ServiceError("Você não tem permissão para alterar esta candidatura.", http_status=403)
    if new_status not in Application.COMPANY_STATUSES:
        raise ServiceError("Status inválido.")
    if application.status in Application.FINAL_STATUSES:
        raise ServiceError("Esta candidatura já foi finalizada.")
    if new_status == application.status:
        raise ServiceError("A candidatura já está neste status.")
    previous = application.status
    application.status = new_status
    application.save(update_fields=["status", "updated_at"])
    ApplicationStatusHistory.objects.create(
        application=application, from_status=previous, to_status=new_status, changed_by=by_user, note=note[:500]
    )
    notify(application.candidate.user, Notification.Type.APPLICATION_STATUS,
           f"Atualização: {application.job.title}", STATUS_MESSAGES.get(new_status, ""), f"/candidaturas?id={application.id}",
           actor=by_user)
    return application


@transaction.atomic
def withdraw(application: Application, by_user) -> Application:
    if application.candidate.user_id != by_user.id:
        raise ServiceError("Você não tem permissão para alterar esta candidatura.", http_status=403)
    if application.status in Application.FINAL_STATUSES:
        raise ServiceError("Esta candidatura já foi finalizada.")
    previous = application.status
    application.status = Application.Status.WITHDRAWN
    application.save(update_fields=["status", "updated_at"])
    ApplicationStatusHistory.objects.create(application=application, from_status=previous, to_status=application.status, changed_by=by_user)
    return application
