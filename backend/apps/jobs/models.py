from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.db import models

from apps.core.choices import EducationLevel, EmploymentType, JobCategory, Seniority, WorkArrangement


class Job(models.Model):
    class Status(models.TextChoices):
        DRAFT = "RASCUNHO", "Rascunho"
        PUBLISHED = "PUBLICADA", "Publicada"
        CLOSED = "ENCERRADA", "Encerrada"
        REMOVED = "REMOVIDA", "Removida pela moderação"

    company = models.ForeignKey("companies.CompanyProfile", on_delete=models.CASCADE, related_name="jobs")
    title = models.CharField(max_length=140)
    description = models.TextField(max_length=6000)
    responsibilities = models.TextField(max_length=4000, blank=True)
    category = models.CharField(max_length=20, choices=JobCategory.choices)
    seniority = models.CharField(max_length=14, choices=Seniority.choices)
    employment_type = models.CharField(max_length=14, choices=EmploymentType.choices)
    work_arrangement = models.CharField(max_length=12, choices=WorkArrangement.choices)
    city = models.CharField(max_length=80, blank=True)
    state = models.CharField(max_length=2, blank=True)
    salary_min = models.PositiveIntegerField(null=True, blank=True)
    salary_max = models.PositiveIntegerField(null=True, blank=True)
    min_years_experience = models.PositiveSmallIntegerField(null=True, blank=True)
    required_education_level = models.CharField(max_length=10, choices=EducationLevel.choices, blank=True)
    education_field = models.CharField(max_length=120, blank=True, help_text="Área de formação desejada.")
    education_required = models.BooleanField(default=False, help_text="Se falso, a formação é apenas desejável.")
    certifications = ArrayField(models.CharField(max_length=120), default=list, blank=True)
    certifications_required = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.DRAFT, db_index=True)
    published_at = models.DateTimeField(null=True, blank=True, db_index=True)
    moderation_note = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-published_at", "-created_at"]
        indexes = [
            models.Index(fields=["status", "-published_at"]),
            models.Index(fields=["company", "status"]),
            models.Index(fields=["status", "work_arrangement"]),
            models.Index(fields=["status", "seniority"]),
            models.Index(fields=["status", "category"]),
            models.Index(fields=["status", "employment_type"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(salary_min__isnull=True) | models.Q(salary_max__isnull=True) | models.Q(salary_max__gte=models.F("salary_min")),
                name="job_salary_range_valid",
            )
        ]

    def __str__(self):
        return self.title

    @property
    def location(self) -> str:
        return ", ".join(p for p in [self.city, self.state] if p)


class JobSkill(models.Model):
    job = models.ForeignKey(Job, on_delete=models.CASCADE, related_name="skills")
    skill = models.ForeignKey("core.Skill", on_delete=models.PROTECT, related_name="job_skills")
    is_required = models.BooleanField(default=True, help_text="Essencial (True) ou desejável (False).")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["job", "skill"], name="unique_job_skill")]


class SavedJob(models.Model):
    candidate = models.ForeignKey("profiles.CandidateProfile", on_delete=models.CASCADE, related_name="saved_jobs")
    job = models.ForeignKey(Job, on_delete=models.CASCADE, related_name="saved_by")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["candidate", "job"], name="unique_saved_job")]
        ordering = ["-created_at"]


class Application(models.Model):
    class Status(models.TextChoices):
        SUBMITTED = "ENVIADA", "Enviada"
        UNDER_REVIEW = "EM_ANALISE", "Em análise"
        IN_PROGRESS = "EM_ANDAMENTO", "Em andamento"
        INTERVIEW = "ENTREVISTA", "Entrevista"
        ACCEPTED = "ACEITA", "Aceita"
        REJECTED = "RECUSADA", "Recusada"
        WITHDRAWN = "RETIRADA", "Retirada pelo candidato"

    FINAL_STATUSES = {Status.ACCEPTED, Status.REJECTED, Status.WITHDRAWN}
    # Statuses a company may set (candidates can only withdraw).
    COMPANY_STATUSES = {Status.UNDER_REVIEW, Status.IN_PROGRESS, Status.INTERVIEW, Status.ACCEPTED, Status.REJECTED}

    job = models.ForeignKey(Job, on_delete=models.CASCADE, related_name="applications")
    candidate = models.ForeignKey("profiles.CandidateProfile", on_delete=models.CASCADE, related_name="applications")
    cover_letter = models.TextField(blank=True, max_length=3000)
    cv_path = models.CharField(max_length=255, blank=True, help_text="Cópia do currículo no momento da candidatura.")
    cv_filename = models.CharField(max_length=160, blank=True)
    status = models.CharField(max_length=14, choices=Status.choices, default=Status.SUBMITTED, db_index=True)
    match_score = models.FloatField(null=True, blank=True, help_text="Compatibilidade no momento da candidatura (informativa).")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [models.UniqueConstraint(fields=["job", "candidate"], name="unique_application_per_job")]
        indexes = [models.Index(fields=["job", "status"]), models.Index(fields=["candidate", "-created_at"])]


class ApplicationStatusHistory(models.Model):
    application = models.ForeignKey(Application, on_delete=models.CASCADE, related_name="history")
    from_status = models.CharField(max_length=14, blank=True)
    to_status = models.CharField(max_length=14)
    changed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    note = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
