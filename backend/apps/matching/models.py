from django.conf import settings
from django.db import models
from pgvector.django import HnswIndex, VectorField

DIM = settings.MATCHING_EMBEDDING_DIM

DEFAULT_WEIGHTS = {
    "skills": 0.30,
    "experience": 0.20,
    "education": 0.10,
    "responsibilities": 0.15,
    "preferences": 0.15,
    "career": 0.10,
}


class MatchingConfig(models.Model):
    """Singleton with the configurable weights (calibrated over time by admins)."""

    weights = models.JSONField(default=dict)
    min_score_to_recommend = models.FloatField(default=0.35)
    min_coverage_to_recommend = models.FloatField(
        default=0.45, help_text="Fração mínima dos critérios avaliada para exibir como recomendação."
    )
    updated_at = models.DateTimeField(auto_now=True)
    updated_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)

    @classmethod
    def current(cls) -> "MatchingConfig":
        config, _ = cls.objects.get_or_create(pk=1, defaults={"weights": DEFAULT_WEIGHTS})
        return config

    def normalized_weights(self) -> dict[str, float]:
        merged = {**DEFAULT_WEIGHTS, **(self.weights or {})}
        total = sum(max(0.0, float(v)) for v in merged.values()) or 1.0
        return {k: max(0.0, float(merged[k])) / total for k in DEFAULT_WEIGHTS}


class CandidateEmbedding(models.Model):
    """Embeddings of a candidate's profile text. ``source_hash`` avoids re-encoding unchanged text."""

    candidate = models.OneToOneField("profiles.CandidateProfile", on_delete=models.CASCADE, related_name="embedding")
    profile_vector = VectorField(dimensions=DIM, null=True)       # whole professional summary
    activities_vector = VectorField(dimensions=DIM, null=True)    # experience descriptions / responsibilities
    career_vector = VectorField(dimensions=DIM, null=True)        # interests, goals, preferred areas
    titles_vector = VectorField(dimensions=DIM, null=True)        # previous job titles + headline
    source_hash = models.CharField(max_length=64)
    model_name = models.CharField(max_length=120)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            HnswIndex(name="cand_profile_vec_hnsw", fields=["profile_vector"], m=16, ef_construction=64, opclasses=["vector_cosine_ops"]),
        ]


class JobEmbedding(models.Model):
    job = models.OneToOneField("jobs.Job", on_delete=models.CASCADE, related_name="embedding")
    profile_vector = VectorField(dimensions=DIM, null=True)       # whole job text
    responsibilities_vector = VectorField(dimensions=DIM, null=True)
    career_vector = VectorField(dimensions=DIM, null=True)        # title + category + area
    title_vector = VectorField(dimensions=DIM, null=True)
    source_hash = models.CharField(max_length=64)
    model_name = models.CharField(max_length=120)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [
            HnswIndex(name="job_profile_vec_hnsw", fields=["profile_vector"], m=16, ef_construction=64, opclasses=["vector_cosine_ops"]),
        ]


class MatchResult(models.Model):
    candidate = models.ForeignKey("profiles.CandidateProfile", on_delete=models.CASCADE, related_name="match_results")
    job = models.ForeignKey("jobs.Job", on_delete=models.CASCADE, related_name="match_results")
    score = models.FloatField(help_text="0–1, normalizado pelas dimensões avaliadas.")
    coverage = models.FloatField(help_text="Fração do peso total que pôde ser avaliada (0–1).")
    rank_score = models.FloatField(db_index=True, help_text="score × (0,7 + 0,3 × coverage) — usado para ordenar.")
    breakdown = models.JSONField(default=dict)
    summary = models.CharField(max_length=300)
    algorithm_version = models.CharField(max_length=20)
    computed_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["candidate", "job"], name="unique_match_pair")]
        indexes = [
            models.Index(fields=["candidate", "-rank_score"]),
            models.Index(fields=["job", "-rank_score"]),
        ]


class MatchingTask(models.Model):
    """Persistent work queue: entities whose recommendations must be recomputed."""

    class Kind(models.TextChoices):
        CANDIDATE = "CANDIDATE", "Candidato"
        JOB = "JOB", "Vaga"

    kind = models.CharField(max_length=10, choices=Kind.choices)
    object_id = models.BigIntegerField()
    reason = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    last_error = models.CharField(max_length=300, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["kind", "object_id"], name="unique_pending_matching_task")]
        ordering = ["created_at"]
