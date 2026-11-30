from rest_framework import serializers

from apps.companies.serializers import CompanySummarySerializer
from apps.core.choices import BR_STATES
from apps.profiles.serializers import CandidateSummarySerializer

from .models import Application, ApplicationStatusHistory, Job


class JobSkillOutSerializer(serializers.Serializer):
    name = serializers.CharField(source="skill.name")
    is_required = serializers.BooleanField()


class JobSkillInSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=80)
    is_required = serializers.BooleanField(default=True)


class MatchMiniSerializer(serializers.Serializer):
    score = serializers.FloatField()
    coverage = serializers.FloatField()
    summary = serializers.CharField()


class JobListSerializer(serializers.ModelSerializer):
    company = CompanySummarySerializer(read_only=True)
    is_saved = serializers.BooleanField(read_only=True, default=False)
    has_applied = serializers.BooleanField(read_only=True, default=False)
    match = serializers.SerializerMethodField()
    labels = serializers.SerializerMethodField()
    excerpt = serializers.SerializerMethodField()
    skill_names = serializers.SerializerMethodField()

    class Meta:
        model = Job
        fields = [
            "id", "title", "company", "city", "state", "work_arrangement", "seniority", "employment_type", "category",
            "salary_min", "salary_max", "published_at", "status", "is_saved", "has_applied", "match", "labels",
            "excerpt", "skill_names",
        ]

    def get_excerpt(self, obj):
        text = " ".join((obj.description or "").split())
        return text if len(text) <= 220 else text[:217].rsplit(" ", 1)[0] + "…"

    def get_skill_names(self, obj):
        # Uses the prefetched skills (essential first); callers prefetch to avoid N+1 queries.
        return [js.skill.name for js in obj.skills.all()][:3]

    def get_match(self, obj):
        m = getattr(obj, "match_cache", None)
        return MatchMiniSerializer(m).data if m else None

    def get_labels(self, obj):
        return {
            "work_arrangement": obj.get_work_arrangement_display(), "seniority": obj.get_seniority_display(),
            "employment_type": obj.get_employment_type_display(), "category": obj.get_category_display(),
        }


class JobDetailSerializer(JobListSerializer):
    skills = JobSkillOutSerializer(many=True, read_only=True)
    match = serializers.SerializerMethodField()

    class Meta(JobListSerializer.Meta):
        fields = JobListSerializer.Meta.fields + [
            "description", "responsibilities", "skills", "min_years_experience", "required_education_level",
            "education_field", "education_required", "certifications", "certifications_required", "created_at", "updated_at",
        ]

    def get_match(self, obj):
        m = getattr(obj, "match_cache", None)
        if not m:
            return None
        return {"score": m.score, "coverage": m.coverage, "summary": m.summary, "breakdown": m.breakdown, "computed_at": m.computed_at}


class JobWriteSerializer(serializers.ModelSerializer):
    skills = JobSkillInSerializer(many=True, required=False)
    state = serializers.ChoiceField(choices=BR_STATES, required=False, allow_blank=True)
    certifications = serializers.ListField(child=serializers.CharField(max_length=120), required=False, max_length=10)

    class Meta:
        model = Job
        fields = [
            "title", "description", "responsibilities", "category", "seniority", "employment_type", "work_arrangement",
            "city", "state", "salary_min", "salary_max", "min_years_experience", "required_education_level",
            "education_field", "education_required", "certifications", "certifications_required", "skills",
        ]
        extra_kwargs = {"title": {"min_length": 4}, "description": {"min_length": 30}}

    def validate(self, attrs):
        lo = attrs.get("salary_min", getattr(self.instance, "salary_min", None))
        hi = attrs.get("salary_max", getattr(self.instance, "salary_max", None))
        if lo and hi and hi < lo:
            raise serializers.ValidationError({"salary_max": "O salário máximo deve ser maior que o mínimo."})
        arrangement = attrs.get("work_arrangement", getattr(self.instance, "work_arrangement", None))
        city = attrs.get("city", getattr(self.instance, "city", ""))
        if arrangement and arrangement != "REMOTO" and not city:
            raise serializers.ValidationError({"city": "Informe a cidade para vagas presenciais ou híbridas."})
        return attrs


class RecruiterJobSerializer(JobDetailSerializer):
    applications_count = serializers.IntegerField(read_only=True, default=0)
    new_applications_count = serializers.IntegerField(read_only=True, default=0)

    class Meta(JobDetailSerializer.Meta):
        fields = JobDetailSerializer.Meta.fields + ["applications_count", "new_applications_count", "moderation_note"]


class StatusHistorySerializer(serializers.ModelSerializer):
    to_status_label = serializers.SerializerMethodField()

    class Meta:
        model = ApplicationStatusHistory
        fields = ["from_status", "to_status", "to_status_label", "note", "created_at"]

    def get_to_status_label(self, obj):
        return Application.Status(obj.to_status).label


class CandidateApplicationSerializer(serializers.ModelSerializer):
    job = JobListSerializer(read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    history = StatusHistorySerializer(many=True, read_only=True)

    class Meta:
        model = Application
        fields = ["id", "job", "status", "status_label", "cover_letter", "cv_filename", "created_at", "updated_at", "history"]


class RecruiterApplicationSerializer(serializers.ModelSerializer):
    candidate = CandidateSummarySerializer(read_only=True)
    job_id = serializers.IntegerField(source="job.id", read_only=True)
    job_title = serializers.CharField(source="job.title", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    has_cv = serializers.SerializerMethodField()
    match = serializers.SerializerMethodField()
    top_skills = serializers.SerializerMethodField()

    class Meta:
        model = Application
        fields = ["id", "job_id", "job_title", "candidate", "status", "status_label", "created_at", "updated_at",
                  "has_cv", "cv_filename", "match", "top_skills"]

    def get_has_cv(self, obj):
        return bool(obj.cv_path)

    def get_match(self, obj):
        m = getattr(obj, "match_cache", None)
        return {"score": m.score, "coverage": m.coverage, "summary": m.summary} if m else None

    def get_top_skills(self, obj):
        return [cs.skill.name for cs in list(obj.candidate.skills.all())[:6]]


class RecruiterApplicationDetailSerializer(RecruiterApplicationSerializer):
    history = StatusHistorySerializer(many=True, read_only=True)

    class Meta(RecruiterApplicationSerializer.Meta):
        fields = RecruiterApplicationSerializer.Meta.fields + ["cover_letter", "history"]

    def get_match(self, obj):
        m = getattr(obj, "match_cache", None)
        return {"score": m.score, "coverage": m.coverage, "summary": m.summary, "breakdown": m.breakdown} if m else None
