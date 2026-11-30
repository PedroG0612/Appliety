"""Recompute and persist recommendations; background queue.

Recommendations are never computed on page load. A change to a candidate profile or
a job enqueues a MatchingTask (see signals.py); a background thread started after the
transaction commits drains the queue. `python manage.py process_matching` drains or
rebuilds it from the command line (e.g. after a restart or via a scheduler).
"""
from __future__ import annotations

import logging
import threading

from django.conf import settings
from django.db import close_old_connections, connection, transaction
from django.db.models import Q

from apps.jobs.models import Job
from apps.notifications.models import Notification
from apps.notifications.services import notify
from apps.profiles.models import CandidateProfile

from . import features
from .models import MatchingConfig, MatchingTask, MatchResult
from .scoring import ALGORITHM_VERSION, score_pair

logger = logging.getLogger("appliety")
NOTIFY_THRESHOLD = 0.75
NOTIFY_MIN_COVERAGE = 0.6  # never notify about a score based on little information


def _persist(rows: list[MatchResult]) -> None:
    if rows:
        MatchResult.objects.bulk_create(
            rows, update_conflicts=True, unique_fields=["candidate", "job"],
            update_fields=["score", "coverage", "rank_score", "breakdown", "summary", "algorithm_version", "computed_at"],
        )


def _build(cdata, jdata, weights, related, candidate_id, job_id) -> MatchResult | None:
    outcome = score_pair(cdata, jdata, weights, related)
    if outcome is None:
        return None
    return MatchResult(
        candidate_id=candidate_id, job_id=job_id, score=outcome.score, coverage=outcome.coverage,
        rank_score=outcome.rank_score, breakdown=outcome.breakdown(weights), summary=outcome.summary,
        algorithm_version=ALGORITHM_VERSION,
    )


def _candidate_eligible(p: CandidateProfile) -> bool:
    return p.user.is_active


def recompute_candidate(candidate_id: int, notify_new: bool = True) -> int:
    profile = features.candidate_queryset().filter(pk=candidate_id).first()
    if profile is None or not _candidate_eligible(profile):
        MatchResult.objects.filter(candidate_id=candidate_id).delete()
        return 0
    emb = features.ensure_candidate_embedding(profile)
    cdata = features.candidate_data(profile, emb)
    jobs_qs = features.job_queryset().filter(status=Job.Status.PUBLISHED, company__user__is_active=True)
    pool = settings.MATCHING_CANDIDATE_POOL
    if settings.MATCHING_USE_PGVECTOR and emb.profile_vector is not None and jobs_qs.count() > pool:
        from pgvector.django import CosineDistance

        jobs_qs = jobs_qs.filter(embedding__isnull=False).order_by(CosineDistance("embedding__profile_vector", emb.profile_vector))[:pool]
    jobs = list(jobs_qs)
    weights = MatchingConfig.current().normalized_weights()
    skill_ids = set(cdata.skills) | {js.skill_id for j in jobs for js in j.skills.all()}
    related = features.related_map(skill_ids)
    previous = set(MatchResult.objects.filter(candidate_id=candidate_id).values_list("job_id", flat=True))
    rows = []
    for job in jobs:
        row = _build(cdata, features.job_data(job), weights, related, profile.id, job.id)
        if row:
            rows.append(row)
    with transaction.atomic():
        MatchResult.objects.filter(candidate_id=candidate_id).exclude(job_id__in=[r.job_id for r in rows]).delete()
        _persist(rows)
    if notify_new:
        # Tell companies about strong new candidates for their jobs (opt-in profiles only).
        if profile.open_to_recommendations and profile.visibility != CandidateProfile.Visibility.PRIVATE:
            for row in rows:
                if row.job_id not in previous and row.rank_score >= NOTIFY_THRESHOLD and row.coverage >= NOTIFY_MIN_COVERAGE:
                    job = next(j for j in jobs if j.id == row.job_id)
                    notify(job.company.user, Notification.Type.RECOMMENDATION, "Novo candidato compatível",
                           f"Um perfil com {round(row.score * 100)}% de compatibilidade combina com \"{job.title}\".",
                           f"/recrutamento/vagas/{job.id}/recomendados")
    return len(rows)


def recompute_job(job_id: int, notify_new: bool = True) -> int:
    job = features.job_queryset().filter(pk=job_id).first()
    if job is None or job.status != Job.Status.PUBLISHED or not job.company.user.is_active:
        MatchResult.objects.filter(job_id=job_id).delete()
        return 0
    emb = features.ensure_job_embedding(job)
    jdata = features.job_data(job, emb)
    cand_qs = features.candidate_queryset().filter(user__is_active=True)
    pool = settings.MATCHING_CANDIDATE_POOL
    if settings.MATCHING_USE_PGVECTOR and cand_qs.count() > pool:
        from pgvector.django import CosineDistance

        missing = cand_qs.filter(embedding__isnull=True)
        for p in missing[:pool]:
            features.ensure_candidate_embedding(p)
        cand_qs = cand_qs.filter(embedding__profile_vector__isnull=False).order_by(
            CosineDistance("embedding__profile_vector", emb.profile_vector))[:pool]
    candidates = list(cand_qs)
    weights = MatchingConfig.current().normalized_weights()
    skill_ids = set(jdata.required_skills + jdata.desired_skills)
    for p in candidates:
        skill_ids |= {cs.skill_id for cs in p.skills.all()}
    related = features.related_map(skill_ids)
    previous = set(MatchResult.objects.filter(job_id=job_id).values_list("candidate_id", flat=True))
    rows = []
    for p in candidates:
        cdata = features.candidate_data(p)  # re-encodes only if the profile text changed
        row = _build(cdata, jdata, weights, related, p.id, job.id)
        if row:
            rows.append(row)
    with transaction.atomic():
        MatchResult.objects.filter(job_id=job_id).exclude(candidate_id__in=[r.candidate_id for r in rows]).delete()
        _persist(rows)
    if notify_new:
        new_strong = sorted((r for r in rows if r.candidate_id not in previous and r.rank_score >= NOTIFY_THRESHOLD
                             and r.coverage >= NOTIFY_MIN_COVERAGE),
                            key=lambda r: r.rank_score, reverse=True)[:25]
        users = {p.id: p.user for p in candidates}
        for row in new_strong:
            notify(users[row.candidate_id], Notification.Type.RECOMMENDATION, "Nova vaga recomendada para você",
                   f"\"{job.title}\" em {job.company.name} — {round(row.score * 100)}% de compatibilidade.",
                   f"/vagas?vaga={job.id}")
    return len(rows)


# -- queue --------------------------------------------------------------------------
def enqueue(kind: str, object_id: int, reason: str = "") -> None:
    MatchingTask.objects.get_or_create(kind=kind, object_id=object_id, defaults={"reason": reason[:80]})
    if settings.MATCHING_ASYNC:
        transaction.on_commit(_wake_worker)


def _claim_next() -> MatchingTask | None:
    """Atomically take one task off the queue (SKIP LOCKED makes concurrent workers safe).

    The row is deleted *before* the computation starts, so any change that happens while
    the recommendations are being computed enqueues a fresh task instead of being lost.
    """
    with transaction.atomic():
        task = (MatchingTask.objects.select_for_update(skip_locked=True)
                .filter(attempts__lt=5).order_by("created_at").first())
        if task is not None:
            MatchingTask.objects.filter(pk=task.pk).delete()
        return task


def process_queue(limit: int | None = None) -> int:
    """Drain pending tasks. Safe to run from several processes at once."""
    done = 0
    while limit is None or done < limit:
        task = _claim_next()
        if task is None:
            break
        try:
            if task.kind == MatchingTask.Kind.CANDIDATE:
                recompute_candidate(task.object_id)
            else:
                recompute_job(task.object_id)
        except Exception as exc:  # re-queue for a later retry (gives up after 5 attempts)
            logger.exception("Falha ao recalcular recomendações (%s %s)", task.kind, task.object_id)
            retry, created = MatchingTask.objects.get_or_create(
                kind=task.kind, object_id=task.object_id,
                defaults={"reason": task.reason, "attempts": task.attempts + 1, "last_error": str(exc)[:300]},
            )
            if not created:
                MatchingTask.objects.filter(pk=retry.pk).update(attempts=task.attempts + 1, last_error=str(exc)[:300])
        done += 1
    return done


_wake = threading.Event()
_worker: threading.Thread | None = None
_worker_lock = threading.Lock()


def _worker_loop():
    while True:
        _wake.wait(timeout=60)
        _wake.clear()
        try:
            close_old_connections()
            process_queue()
        except Exception:
            logger.exception("Erro no processamento da fila de matching")
        finally:
            connection.close()


def _wake_worker():
    global _worker
    with _worker_lock:
        if _worker is None or not _worker.is_alive():
            _worker = threading.Thread(target=_worker_loop, name="matching-worker", daemon=True)
            _worker.start()
    _wake.set()


def rebuild_all() -> tuple[int, int]:
    """Enqueue every published job and active candidate (used after weight changes)."""
    jobs = list(Job.objects.filter(status=Job.Status.PUBLISHED).values_list("id", flat=True))
    candidates = list(CandidateProfile.objects.filter(user__is_active=True).values_list("id", flat=True))
    for cid in candidates:
        MatchingTask.objects.get_or_create(kind=MatchingTask.Kind.CANDIDATE, object_id=cid, defaults={"reason": "rebuild"})
    if settings.MATCHING_ASYNC:
        transaction.on_commit(_wake_worker)
    return len(jobs), len(candidates)


def visible_to_companies_q(prefix: str = "candidate__") -> Q:
    return Q(**{f"{prefix}open_to_recommendations": True}) & ~Q(**{f"{prefix}visibility": CandidateProfile.Visibility.PRIVATE}) & Q(
        **{f"{prefix}user__is_active": True})
