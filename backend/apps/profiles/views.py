from django.db import transaction
from django.db.models import Count, Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import viewsets
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.generics import ListAPIView
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from apps.core import storage
from apps.core.exceptions import ServiceError
from apps.core.permissions import IsCandidate
from apps.core.skills import resolve_skill
from apps.social.models import Connection

from .access import can_view_cv, can_view_profile
from .models import CandidateProfile, CandidateSkill, Certification, Education, Experience, Language
from .serializers import (
    CandidateEditSerializer, CandidateOwnSerializer, CandidatePublicSerializer, CandidateSummarySerializer,
    CertificationSerializer, EducationSerializer, ExperienceSerializer, LanguageSerializer, SkillInputSerializer,
)


def profile_queryset():
    accepted = Connection.Status.ACCEPTED
    return CandidateProfile.objects.select_related("user").prefetch_related(
        Prefetch("skills", queryset=CandidateSkill.objects.select_related("skill").order_by("skill__name")),
        "experiences", "educations", "certifications", "languages",
    ).annotate(
        connections_count=Count("user__connections_sent", filter=Q(user__connections_sent__status=accepted), distinct=True)
        + Count("user__connections_received", filter=Q(user__connections_received__status=accepted), distinct=True)
    )


def own_profile(user) -> CandidateProfile:
    return profile_queryset().get(user=user)


@api_view(["GET", "PATCH"])
@permission_classes([IsCandidate])
def my_profile(request):
    profile = own_profile(request.user)
    if request.method == "PATCH":
        s = CandidateEditSerializer(profile, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        profile = own_profile(request.user)
    return Response(CandidateOwnSerializer(profile).data)


@api_view(["GET"])
def profile_detail(request, pk: int):
    profile = get_object_or_404(profile_queryset(), pk=pk)
    if not can_view_profile(request.user, profile):
        return Response({"detail": "Este perfil é privado.", "code": "private_profile"}, status=403)
    if request.user.id == profile.user_id:
        return Response(CandidateOwnSerializer(profile).data)
    data = CandidatePublicSerializer(profile).data
    data["can_view_cv"] = bool(profile.cv_path) and can_view_cv(request.user, profile)
    return Response(data)


class CandidateSearchView(ListAPIView):
    """People search for the network page (respects visibility)."""

    serializer_class = CandidateSummarySerializer

    def get_queryset(self):
        user = self.request.user
        qs = CandidateProfile.objects.select_related("user").filter(user__is_active=True).exclude(user=user)
        if user.is_company:
            qs = qs.filter(open_to_recommendations=True).exclude(visibility=CandidateProfile.Visibility.PRIVATE)
        elif not user.is_platform_admin:
            qs = qs.exclude(visibility=CandidateProfile.Visibility.PRIVATE)
        q = self.request.query_params.get("q", "").strip()
        if q:
            qs = qs.filter(Q(full_name__icontains=q) | Q(headline__icontains=q) | Q(skills__skill__name__iexact=q)).distinct()
        return qs.order_by("full_name")


@api_view(["PUT"])
@permission_classes([IsCandidate])
def replace_skills(request):
    items = SkillInputSerializer(data=request.data.get("skills", []), many=True)
    items.is_valid(raise_exception=True)
    if len(items.validated_data) > 50:
        raise ServiceError("Cadastre no máximo 50 habilidades.")
    profile = request.user.candidate_profile
    with transaction.atomic():
        seen = {}
        for item in items.validated_data:
            skill = resolve_skill(item["name"])
            seen[skill.id] = CandidateSkill(profile=profile, skill=skill, level=item.get("level", ""), years=item.get("years"))
        CandidateSkill.objects.filter(profile=profile).delete()
        CandidateSkill.objects.bulk_create(seen.values())
        profile.save(update_fields=["updated_at"])  # triggers matching invalidation
    return Response(CandidateOwnSerializer(own_profile(request.user)).data)


class _OwnedSectionViewSet(viewsets.ModelViewSet):
    permission_classes = [IsCandidate]
    pagination_class = None
    model = None

    def get_queryset(self):
        return self.model.objects.filter(profile__user=self.request.user)

    def perform_create(self, serializer):
        profile = self.request.user.candidate_profile
        if self.model.objects.filter(profile=profile).count() >= 30:
            raise ServiceError("Limite de itens atingido para esta seção.")
        serializer.save(profile=profile)


class ExperienceViewSet(_OwnedSectionViewSet):
    model = Experience
    serializer_class = ExperienceSerializer


class EducationViewSet(_OwnedSectionViewSet):
    model = Education
    serializer_class = EducationSerializer


class CertificationViewSet(_OwnedSectionViewSet):
    model = Certification
    serializer_class = CertificationSerializer


class LanguageViewSet(_OwnedSectionViewSet):
    model = Language
    serializer_class = LanguageSerializer

    def perform_create(self, serializer):
        profile = self.request.user.candidate_profile
        if Language.objects.filter(profile=profile, name__iexact=serializer.validated_data["name"]).exists():
            raise ServiceError("Este idioma já está no seu perfil.")
        serializer.save(profile=profile)


@api_view(["POST", "DELETE"])
@permission_classes([IsCandidate])
@parser_classes([MultiPartParser])
def profile_image(request, kind: str):
    if kind not in ("avatar", "cover"):
        return Response({"detail": "Tipo de imagem inválido."}, status=400)
    profile = request.user.candidate_profile
    field = f"{kind}_path"
    old = getattr(profile, field)
    if request.method == "DELETE":
        setattr(profile, field, "")
    else:
        upload = request.FILES.get("file")
        if not upload:
            raise ServiceError("Selecione uma imagem.")
        setattr(profile, field, storage.store_public_image(upload, kind, request.user.id).path)
    profile.save(update_fields=[field, "updated_at"])
    if old:
        transaction.on_commit(lambda: storage.delete_public(old))
    return Response(CandidateOwnSerializer(own_profile(request.user)).data)


@api_view(["POST", "DELETE"])
@permission_classes([IsCandidate])
@parser_classes([MultiPartParser])
def profile_cv(request):
    profile = request.user.candidate_profile
    old = profile.cv_path
    if request.method == "DELETE":
        profile.cv_path, profile.cv_filename, profile.cv_uploaded_at = "", "", None
    else:
        upload = request.FILES.get("file")
        if not upload:
            raise ServiceError("Selecione um arquivo PDF.")
        stored = storage.store_private_document(upload, "cv", request.user.id)
        if stored.content_type != "application/pdf":
            storage.delete_private(stored.path)
            raise ServiceError("O currículo deve estar em PDF.")
        profile.cv_path, profile.cv_filename, profile.cv_uploaded_at = stored.path, upload.name[:160], timezone.now()
    profile.save(update_fields=["cv_path", "cv_filename", "cv_uploaded_at", "updated_at"])
    # Applications keep their own snapshot path, so only delete files no application references.
    if old and not profile.applications.filter(cv_path=old).exists():
        transaction.on_commit(lambda: storage.delete_private(old))
    return Response(CandidateOwnSerializer(own_profile(request.user)).data)


@api_view(["GET"])
def profile_cv_url(request, pk: int):
    profile = get_object_or_404(CandidateProfile.objects.select_related("user"), pk=pk)
    if not profile.cv_path:
        return Response({"detail": "Este candidato não enviou currículo."}, status=404)
    if not can_view_cv(request.user, profile):
        return Response({"detail": "Você não tem permissão para acessar este currículo."}, status=403)
    return Response({"url": storage.get_storage().signed_url(profile.cv_path), "filename": profile.cv_filename})
