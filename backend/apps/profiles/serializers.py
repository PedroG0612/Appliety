from datetime import date

from rest_framework import serializers

from apps.core.choices import BR_STATES, EmploymentType, JobCategory, SkillLevel, WorkArrangement
from apps.core.storage import public_url

from .models import CandidateProfile, CandidateSkill, Certification, Education, Experience, Language


class CandidateSkillSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="skill.name", read_only=True)
    skill_id = serializers.IntegerField(source="skill.id", read_only=True)

    class Meta:
        model = CandidateSkill
        fields = ["id", "skill_id", "name", "level", "years"]


class SkillInputSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=80)
    level = serializers.ChoiceField(choices=SkillLevel.choices, required=False, allow_blank=True)
    years = serializers.IntegerField(min_value=0, max_value=50, required=False, allow_null=True)


class ExperienceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Experience
        fields = ["id", "title", "company_name", "employment_type", "location", "start_date", "end_date", "is_current", "description"]

    def validate(self, attrs):
        start = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end = attrs.get("end_date", getattr(self.instance, "end_date", None))
        current = attrs.get("is_current", getattr(self.instance, "is_current", False))
        if start and start > date.today():
            raise serializers.ValidationError({"start_date": "A data de início não pode estar no futuro."})
        if current:
            attrs["end_date"] = None
        elif not end:
            raise serializers.ValidationError({"end_date": "Informe a data de término ou marque como emprego atual."})
        elif start and end < start:
            raise serializers.ValidationError({"end_date": "A data de término deve ser posterior ao início."})
        return attrs


class EducationSerializer(serializers.ModelSerializer):
    level_label = serializers.CharField(source="get_level_display", read_only=True)

    class Meta:
        model = Education
        fields = ["id", "institution", "level", "level_label", "field_of_study", "start_year", "end_year", "is_current"]

    def validate(self, attrs):
        start, end = attrs.get("start_year"), attrs.get("end_year")
        if start and end and end < start:
            raise serializers.ValidationError({"end_year": "O ano de conclusão deve ser posterior ao início."})
        return attrs


class CertificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Certification
        fields = ["id", "name", "issuer", "issued_at", "credential_url"]


class LanguageSerializer(serializers.ModelSerializer):
    proficiency_label = serializers.CharField(source="get_proficiency_display", read_only=True)

    class Meta:
        model = Language
        fields = ["id", "name", "proficiency", "proficiency_label"]


class CandidateSummarySerializer(serializers.ModelSerializer):
    avatar_url = serializers.SerializerMethodField()
    user_id = serializers.IntegerField(source="user.id", read_only=True)

    class Meta:
        model = CandidateProfile
        fields = ["id", "user_id", "full_name", "headline", "city", "state", "avatar_url"]

    def get_avatar_url(self, obj):
        return public_url(obj.avatar_path)


class CandidatePublicSerializer(CandidateSummarySerializer):
    cover_url = serializers.SerializerMethodField()
    skills = CandidateSkillSerializer(many=True, read_only=True)
    experiences = ExperienceSerializer(many=True, read_only=True)
    educations = EducationSerializer(many=True, read_only=True)
    certifications = CertificationSerializer(many=True, read_only=True)
    languages = LanguageSerializer(many=True, read_only=True)
    has_cv = serializers.SerializerMethodField()
    connections_count = serializers.IntegerField(read_only=True, default=0)

    class Meta(CandidateSummarySerializer.Meta):
        fields = CandidateSummarySerializer.Meta.fields + [
            "cover_url", "about", "professional_interests", "skills", "experiences", "educations", "certifications",
            "languages", "has_cv", "connections_count", "created_at",
        ]

    def get_cover_url(self, obj):
        return public_url(obj.cover_path)

    def get_has_cv(self, obj):
        return bool(obj.cv_path)


class CandidateOwnSerializer(CandidatePublicSerializer):
    """Full profile for its owner, including preferences and privacy settings."""

    cv_filename = serializers.CharField(read_only=True)
    cv_uploaded_at = serializers.DateTimeField(read_only=True)
    completeness = serializers.SerializerMethodField()

    class Meta(CandidatePublicSerializer.Meta):
        fields = CandidatePublicSerializer.Meta.fields + [
            "career_goals", "preferred_categories", "preferred_work_arrangements", "preferred_employment_types",
            "preferred_locations", "salary_expectation", "open_to_relocation", "visibility", "open_to_recommendations",
            "cv_filename", "cv_uploaded_at", "completeness",
        ]

    def get_completeness(self, obj):
        checks = {
            "Foto de perfil": bool(obj.avatar_path),
            "Título profissional": bool(obj.headline),
            "Localização": bool(obj.city and obj.state),
            "Sobre": len(obj.about or "") >= 50,
            "Habilidades (3+)": len(obj.skills.all()) >= 3,
            "Experiência ou formação": bool(len(obj.experiences.all()) or len(obj.educations.all())),
            "Preferências de trabalho": bool(obj.preferred_work_arrangements or obj.preferred_employment_types),
            "Interesses ou objetivos": bool(obj.professional_interests or obj.career_goals or obj.preferred_categories),
            "Currículo (PDF)": bool(obj.cv_path),
        }
        done = sum(checks.values())
        return {"percent": round(100 * done / len(checks)), "missing": [k for k, v in checks.items() if not v]}


class CandidateEditSerializer(serializers.ModelSerializer):
    state = serializers.ChoiceField(choices=BR_STATES, required=False, allow_blank=True)
    preferred_categories = serializers.ListField(child=serializers.ChoiceField(choices=JobCategory.choices), required=False, max_length=8)
    preferred_work_arrangements = serializers.ListField(child=serializers.ChoiceField(choices=WorkArrangement.choices), required=False)
    preferred_employment_types = serializers.ListField(child=serializers.ChoiceField(choices=EmploymentType.choices), required=False)
    preferred_locations = serializers.ListField(child=serializers.CharField(max_length=80), required=False, max_length=10)

    class Meta:
        model = CandidateProfile
        fields = [
            "full_name", "headline", "city", "state", "about", "professional_interests", "career_goals",
            "preferred_categories", "preferred_work_arrangements", "preferred_employment_types", "preferred_locations",
            "salary_expectation", "open_to_relocation", "visibility", "open_to_recommendations",
        ]
        extra_kwargs = {"full_name": {"min_length": 3}}

    def validate(self, attrs):
        for key in ("preferred_categories", "preferred_work_arrangements", "preferred_employment_types"):
            if key in attrs:
                attrs[key] = list(dict.fromkeys(attrs[key]))
        if "preferred_locations" in attrs:
            attrs["preferred_locations"] = list(dict.fromkeys(x.strip() for x in attrs["preferred_locations"] if x.strip()))
        return attrs
