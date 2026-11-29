from rest_framework import serializers

from apps.core.choices import BR_STATES
from apps.core.storage import public_url

from .models import CompanyProfile, CompanyVerification, VerificationDocument, VerificationReview
from .verification import format_cnpj


class CompanySummarySerializer(serializers.ModelSerializer):
    logo_url = serializers.SerializerMethodField()
    is_verified = serializers.BooleanField(read_only=True)

    class Meta:
        model = CompanyProfile
        fields = ["id", "name", "logo_url", "industry", "city", "state", "is_verified", "is_demo"]

    def get_logo_url(self, obj):
        return public_url(obj.logo_path)


class CompanyPublicSerializer(CompanySummarySerializer):
    cover_url = serializers.SerializerMethodField()
    cnpj = serializers.SerializerMethodField()
    user_id = serializers.IntegerField(source="user.id", read_only=True)
    open_jobs_count = serializers.IntegerField(read_only=True, default=0)

    class Meta(CompanySummarySerializer.Meta):
        fields = CompanySummarySerializer.Meta.fields + [
            "user_id", "legal_name", "trade_name", "cnpj", "cover_url", "description", "website", "size",
            "contact_email", "contact_phone", "verification_status", "verified_at", "open_jobs_count", "created_at",
        ]

    def get_cover_url(self, obj):
        return public_url(obj.cover_path)

    def get_cnpj(self, obj):
        return format_cnpj(obj.cnpj)


class CompanyEditSerializer(serializers.ModelSerializer):
    state = serializers.ChoiceField(choices=BR_STATES, required=False, allow_blank=True)

    class Meta:
        model = CompanyProfile
        fields = [
            "name", "legal_name", "trade_name", "description", "industry", "city", "state", "website", "size",
            "contact_email", "contact_phone", "representative_name", "representative_role",
        ]

    def validate(self, attrs):
        # Official data is locked once a human approved the verification.
        if self.instance and self.instance.is_verified:
            locked = [f for f in ("legal_name", "trade_name") if f in attrs and attrs[f] != getattr(self.instance, f)]
            if locked:
                raise serializers.ValidationError(
                    {f: "Dado oficial bloqueado após a verificação. Solicite a alteração ao suporte." for f in locked}
                )
        return attrs


class VerificationDocumentSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)

    class Meta:
        model = VerificationDocument
        fields = ["id", "kind", "kind_label", "original_name", "content_type", "size", "uploaded_at", "is_demo_placeholder"]


class VerificationReviewSerializer(serializers.ModelSerializer):
    actor_email = serializers.SerializerMethodField()
    action_label = serializers.CharField(source="get_action_display", read_only=True)

    class Meta:
        model = VerificationReview
        fields = ["id", "action", "action_label", "from_status", "to_status", "reason", "created_at", "actor_email"]

    def get_actor_email(self, obj):
        if obj.actor is None:
            return "Sistema (consulta automática)" if obj.action == VerificationReview.Action.AUTO_CHECK else None
        if obj.actor.is_platform_admin and not self.context.get("admin_view"):
            return "Equipe Appliety"  # companies do not see which administrator reviewed them
        return obj.actor.email


class VerificationSerializer(serializers.ModelSerializer):
    documents = VerificationDocumentSerializer(many=True, read_only=True)
    reviews = VerificationReviewSerializer(many=True, read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = CompanyVerification
        fields = [
            "status", "status_label", "api_status", "automated_summary", "checked_at", "submitted_at",
            "requested_documents_note", "documents", "reviews",
        ]


class AdminVerificationSerializer(VerificationSerializer):
    company = CompanyPublicSerializer(read_only=True)
    representative_name = serializers.CharField(source="company.representative_name", read_only=True)
    representative_role = serializers.CharField(source="company.representative_role", read_only=True)
    account_email = serializers.CharField(source="company.user.email", read_only=True)

    class Meta(VerificationSerializer.Meta):
        fields = VerificationSerializer.Meta.fields + [
            "id", "company", "representative_name", "representative_role", "account_email", "api_data", "comparison", "qsa_evidence",
        ]
