from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.core import storage
from apps.core.exceptions import ServiceError
from apps.core.permissions import IsCompany
from apps.core.throttles import scoped
from apps.jobs.models import Job

from . import verification as verif
from .models import CompanyProfile, CompanyVerification, VerificationDocument, VerificationStatus
from .serializers import CompanyEditSerializer, CompanyPublicSerializer, VerificationSerializer


def _company_qs():
    return CompanyProfile.objects.select_related("user").annotate(
        open_jobs_count=Count("jobs", filter=Q(jobs__status=Job.Status.PUBLISHED))
    )


@api_view(["GET"])
@permission_classes([AllowAny])
def company_detail(request, pk: int):
    company = get_object_or_404(_company_qs().filter(user__is_active=True), pk=pk)
    return Response(CompanyPublicSerializer(company).data)


@api_view(["GET", "PATCH"])
@permission_classes([IsCompany])
def my_company(request):
    company = _company_qs().get(user=request.user)
    if request.method == "PATCH":
        s = CompanyEditSerializer(company, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        s.save()
        company = _company_qs().get(pk=company.pk)
    return Response(CompanyPublicSerializer(company).data)


@api_view(["POST", "DELETE"])
@permission_classes([IsCompany])
@parser_classes([MultiPartParser])
def company_image(request, kind: str):
    if kind not in ("logo", "cover"):
        return Response({"detail": "Tipo de imagem inválido."}, status=400)
    company = request.user.company_profile
    field = f"{kind}_path"
    old = getattr(company, field)
    if request.method == "DELETE":
        setattr(company, field, "")
    else:
        upload = request.FILES.get("file")
        if not upload:
            raise ServiceError("Selecione uma imagem.")
        stored = storage.store_public_image(upload, kind, company.user_id)
        setattr(company, field, stored.path)
    company.save(update_fields=[field, "updated_at"])
    if old:
        transaction.on_commit(lambda: storage.delete_public(old))
    return Response(CompanyPublicSerializer(_company_qs().get(pk=company.pk)).data)


@api_view(["GET"])
@permission_classes([AllowAny])
@scoped("cnpj_lookup")
def cnpj_lookup(request):
    """Autofill for the registration form. Returns only public registry data."""
    cnpj = verif.normalize_cnpj(request.query_params.get("cnpj", ""))
    if not verif.validate_cnpj(cnpj):
        return Response({"detail": "CNPJ inválido."}, status=400)
    result = verif.lookup_cnpj(cnpj)
    if result.status == "NOT_FOUND":
        return Response({"found": False, "available": True})
    if result.status != "OK":
        return Response({"found": False, "available": False})
    d = result.data
    return Response({
        "found": True, "available": True, "razao_social": d["razao_social"], "nome_fantasia": d["nome_fantasia"],
        "municipio": d["municipio"], "uf": d["uf"], "situacao_cadastral": d["situacao_cadastral"],
    })


def _verification_for(user) -> CompanyVerification:
    company = user.company_profile
    v, _ = CompanyVerification.objects.get_or_create(company=company)
    return CompanyVerification.objects.prefetch_related("documents", "reviews__actor").get(pk=v.pk)


@api_view(["GET"])
@permission_classes([IsCompany])
def my_verification(request):
    return Response(VerificationSerializer(_verification_for(request.user)).data)


@api_view(["POST"])
@permission_classes([IsCompany])
@scoped("cnpj_lookup")
def retry_verification(request):
    v = _verification_for(request.user)
    if v.status not in (VerificationStatus.PENDING,) or v.api_status == "OK":
        raise ServiceError("A consulta automática só pode ser refeita quando a BrasilAPI estava indisponível.")
    verif.start_verification(request.user.company_profile.pk)
    return Response(VerificationSerializer(_verification_for(request.user)).data)


@api_view(["POST"])
@permission_classes([IsCompany])
@parser_classes([MultiPartParser])
def upload_verification_document(request):
    v = _verification_for(request.user)
    if v.status == VerificationStatus.APPROVED:
        raise ServiceError("A empresa já está verificada.")
    if v.documents.count() >= 10:
        raise ServiceError("Limite de 10 documentos atingido.")
    kind = request.data.get("kind")
    if kind not in VerificationDocument.Kind.values:
        raise ServiceError("Selecione o tipo de documento.")
    upload = request.FILES.get("file")
    if not upload:
        raise ServiceError("Selecione um arquivo.")
    stored = storage.store_private_document(upload, "verification", request.user.id)
    with transaction.atomic():
        doc = VerificationDocument.objects.create(
            verification=v, kind=kind, path=stored.path, original_name=upload.name[:160],
            content_type=stored.content_type, size=stored.size, uploaded_by=request.user,
        )
        verif.document_uploaded(v, request.user, f"{doc.get_kind_display()}: {doc.original_name}")
    return Response(VerificationSerializer(_verification_for(request.user)).data, status=status.HTTP_201_CREATED)


@api_view(["GET"])
def verification_document_url(request, pk: int):
    """Short-lived signed URL. Only the owning company or an administrator."""
    doc = get_object_or_404(VerificationDocument.objects.select_related("verification__company"), pk=pk)
    is_owner = request.user.is_company and doc.verification.company.user_id == request.user.id
    if not (is_owner or request.user.is_platform_admin):
        return Response({"detail": "Você não tem permissão para acessar este documento."}, status=403)
    return Response({"url": storage.get_storage().signed_url(doc.path), "expires_in": settings.SUPABASE_SIGNED_URL_EXPIRES})
