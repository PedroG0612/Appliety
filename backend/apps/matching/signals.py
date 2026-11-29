"""Automatic invalidation: any change that can affect compatibility enqueues a recompute."""
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from apps.jobs.models import Job, JobSkill
from apps.profiles.models import CandidateProfile, CandidateSkill, Certification, Education, Experience

from .engine import enqueue
from .models import MatchingTask, MatchResult

CANDIDATE_SECTIONS = (CandidateSkill, Experience, Education, Certification)


@receiver(post_save, sender=CandidateProfile)
def candidate_changed(sender, instance, raw=False, **kwargs):
    if not raw:
        enqueue(MatchingTask.Kind.CANDIDATE, instance.pk, "perfil atualizado")


def _section_changed(sender, instance, raw=False, **kwargs):
    if not raw:
        enqueue(MatchingTask.Kind.CANDIDATE, instance.profile_id, f"{sender.__name__} alterado")


for _model in CANDIDATE_SECTIONS:
    post_save.connect(_section_changed, sender=_model, dispatch_uid=f"match_{_model.__name__}_save")
    post_delete.connect(_section_changed, sender=_model, dispatch_uid=f"match_{_model.__name__}_delete")


@receiver(post_save, sender=Job)
def job_changed(sender, instance, raw=False, **kwargs):
    if raw:
        return
    if instance.status == Job.Status.PUBLISHED:
        enqueue(MatchingTask.Kind.JOB, instance.pk, "vaga criada ou editada")
    else:
        MatchResult.objects.filter(job=instance).delete()


@receiver(post_save, sender=JobSkill)
@receiver(post_delete, sender=JobSkill)
def job_skill_changed(sender, instance, raw=False, **kwargs):
    if not raw and Job.objects.filter(pk=instance.job_id, status=Job.Status.PUBLISHED).exists():
        enqueue(MatchingTask.Kind.JOB, instance.job_id, "requisitos alterados")
