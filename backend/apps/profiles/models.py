from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.db import models

from apps.core.choices import EducationLevel, EmploymentType, JobCategory, SkillLevel, WorkArrangement


class CandidateProfile(models.Model):
    class Visibility(models.TextChoices):
        PUBLIC = "PUBLICO", "Todos os usuários da Appliety"
        CONNECTIONS = "CONEXOES", "Somente conexões e empresas com quem me candidatei"
        PRIVATE = "PRIVADO", "Somente eu"

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="candidate_profile")
    full_name = models.CharField(max_length=120)
    headline = models.CharField(max_length=160, blank=True)
    city = models.CharField(max_length=80, blank=True)
    state = models.CharField(max_length=2, blank=True)
    about = models.TextField(blank=True, max_length=3000)
    avatar_path = models.CharField(max_length=255, blank=True)
    cover_path = models.CharField(max_length=255, blank=True)
    cv_path = models.CharField(max_length=255, blank=True, help_text="Bucket privado.")
    cv_filename = models.CharField(max_length=160, blank=True)
    cv_uploaded_at = models.DateTimeField(null=True, blank=True)

    # Career direction and preferences (used by matching only when declared)
    professional_interests = models.TextField(blank=True, max_length=1000)
    career_goals = models.TextField(blank=True, max_length=1000)
    preferred_categories = ArrayField(models.CharField(max_length=20, choices=JobCategory.choices), default=list, blank=True)
    preferred_work_arrangements = ArrayField(models.CharField(max_length=12, choices=WorkArrangement.choices), default=list, blank=True)
    preferred_employment_types = ArrayField(models.CharField(max_length=14, choices=EmploymentType.choices), default=list, blank=True)
    preferred_locations = ArrayField(models.CharField(max_length=80), default=list, blank=True)
    salary_expectation = models.PositiveIntegerField(null=True, blank=True, help_text="Mensal, em reais. Opcional.")
    open_to_relocation = models.BooleanField(default=False)

    # Privacy
    visibility = models.CharField(max_length=10, choices=Visibility.choices, default=Visibility.PUBLIC)
    open_to_recommendations = models.BooleanField(
        default=True, help_text="Permite que empresas vejam este perfil nas recomendações de candidatos."
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=["open_to_recommendations", "visibility"])]

    def __str__(self):
        return self.full_name

    @property
    def location(self) -> str:
        return ", ".join(p for p in [self.city, self.state] if p)


class CandidateSkill(models.Model):
    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name="skills")
    skill = models.ForeignKey("core.Skill", on_delete=models.PROTECT, related_name="candidate_skills")
    level = models.CharField(max_length=14, choices=SkillLevel.choices, blank=True)
    years = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["profile", "skill"], name="unique_candidate_skill")]


class Experience(models.Model):
    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name="experiences")
    title = models.CharField(max_length=120)
    company_name = models.CharField(max_length=120)
    employment_type = models.CharField(max_length=14, choices=EmploymentType.choices, blank=True)
    location = models.CharField(max_length=120, blank=True)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)
    is_current = models.BooleanField(default=False)
    description = models.TextField(blank=True, max_length=3000)

    class Meta:
        ordering = ["-is_current", "-start_date"]


class Education(models.Model):
    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name="educations")
    institution = models.CharField(max_length=160)
    level = models.CharField(max_length=10, choices=EducationLevel.choices)
    field_of_study = models.CharField(max_length=120, blank=True)
    start_year = models.PositiveSmallIntegerField(null=True, blank=True)
    end_year = models.PositiveSmallIntegerField(null=True, blank=True)
    is_current = models.BooleanField(default=False)

    class Meta:
        ordering = ["-is_current", "-end_year"]


class Certification(models.Model):
    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name="certifications")
    name = models.CharField(max_length=160)
    issuer = models.CharField(max_length=120, blank=True)
    issued_at = models.DateField(null=True, blank=True)
    credential_url = models.URLField(blank=True)

    class Meta:
        ordering = ["-issued_at"]


class Language(models.Model):
    class Proficiency(models.TextChoices):
        BASIC = "BASICO", "Básico"
        INTERMEDIATE = "INTERMEDIARIO", "Intermediário"
        ADVANCED = "AVANCADO", "Avançado"
        FLUENT = "FLUENTE", "Fluente"
        NATIVE = "NATIVO", "Nativo"

    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name="languages")
    name = models.CharField(max_length=60)
    proficiency = models.CharField(max_length=14, choices=Proficiency.choices)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["profile", "name"], name="unique_candidate_language")]
