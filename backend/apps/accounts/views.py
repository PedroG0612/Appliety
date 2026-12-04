import secrets
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.http import HttpResponseRedirect
from django.middleware.csrf import get_token
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from apps.core.choices import BR_STATES
from apps.core.storage import public_url
from apps.core.throttles import scoped

from . import linkedin, services
from .models import LinkedInAccount, User


def serialize_me(user: User) -> dict:
    data = {
        "id": user.id, "email": user.email, "role": user.role, "email_verified": user.email_verified,
        "display_name": user.display_name, "avatar_url": None, "headline": "", "profile_id": None,
        "is_demo": user.is_demo,
    }
    if user.is_candidate and hasattr(user, "candidate_profile"):
        p = user.candidate_profile
        data.update(avatar_url=public_url(p.avatar_path), headline=p.headline, profile_id=p.id)
    elif user.is_company and hasattr(user, "company_profile"):
        c = user.company_profile
        data.update(
            avatar_url=public_url(c.logo_path), headline=c.industry, profile_id=c.id,
            verification_status=c.verification_status,
        )
    return data


class CandidateRegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(min_length=8, max_length=128, write_only=True)
    full_name = serializers.CharField(min_length=3, max_length=120)
    accept_terms = serializers.BooleanField()

    def validate_accept_terms(self, value):
        if not value:
            raise serializers.ValidationError("É preciso aceitar os termos de uso e a política de privacidade.")
        return value


class CompanyRegisterSerializer(CandidateRegisterSerializer):
    full_name = None
    representative_name = serializers.CharField(min_length=3, max_length=120)
    representative_role = serializers.CharField(max_length=80, required=False, allow_blank=True)
    legal_name = serializers.CharField(min_length=2, max_length=200)
    trade_name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    cnpj = serializers.CharField(max_length=20)
    city = serializers.CharField(max_length=80, required=False, allow_blank=True)
    state = serializers.ChoiceField(choices=BR_STATES, required=False, allow_blank=True)


@api_view(["GET"])
@permission_classes([AllowAny])
@ensure_csrf_cookie
def csrf(request):
    return Response({"csrfToken": get_token(request)})


@api_view(["POST"])
@permission_classes([AllowAny])
@scoped("register")
def register_candidate(request):
    s = CandidateRegisterSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    user = services.register_candidate(email=s.validated_data["email"], password=s.validated_data["password"], full_name=s.validated_data["full_name"])
    login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    return Response(serialize_me(user), status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([AllowAny])
@scoped("register")
def register_company(request):
    s = CompanyRegisterSerializer(data=request.data)
    s.is_valid(raise_exception=True)
    d = s.validated_data
    user = services.register_company(email=d.pop("email"), password=d.pop("password"), company=d)
    login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    return Response(serialize_me(user), status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([AllowAny])
@scoped("login")
def login_view(request):
    email = str(request.data.get("email", "")).strip().lower()
    password = str(request.data.get("password", ""))
    user = authenticate(request, username=email, password=password)
    if user is None:
        inactive = User.objects.filter(email=email, is_active=False).first()
        if inactive and inactive.check_password(password):
            return Response({"detail": "Esta conta está suspensa. Entre em contato com o suporte."}, status=403)
        return Response({"detail": "E-mail ou senha incorretos."}, status=400)
    login(request, user)
    return Response(serialize_me(user))


@api_view(["POST"])
@permission_classes([AllowAny])
def logout_view(request):
    logout(request)
    return Response(status=204)


@api_view(["GET"])
@permission_classes([AllowAny])
def me(request):
    if not request.user.is_authenticated:
        return Response({"user": None})
    user = User.objects.select_related("candidate_profile", "company_profile").get(pk=request.user.pk)
    return Response({"user": serialize_me(user)})


@api_view(["POST"])
@permission_classes([AllowAny])
def confirm_email(request):
    user = services.confirm_email(str(request.data.get("token", "")))
    return Response({"detail": "E-mail confirmado com sucesso.", "email": user.email})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
@scoped("resend_confirmation")
def resend_confirmation(request):
    if request.user.email_verified:
        return Response({"detail": "Seu e-mail já está confirmado."})
    services.send_confirmation(request.user)
    return Response({"detail": "Enviamos um novo link de confirmação para o seu e-mail."})


@api_view(["POST"])
@permission_classes([AllowAny])
@scoped("password_reset")
def password_reset(request):
    services.request_password_reset(str(request.data.get("email", "")))
    return Response({"detail": "Se houver uma conta com este e-mail, você receberá um link para criar uma nova senha."})


@api_view(["POST"])
@permission_classes([AllowAny])
@scoped("password_reset")
def password_reset_confirm(request):
    services.reset_password(str(request.data.get("token", "")), str(request.data.get("password", "")))
    return Response({"detail": "Senha alterada. Você já pode entrar com a nova senha."})


@api_view(["POST"])
@scoped("login")
def change_password(request):
    services.change_password(request.user, str(request.data.get("current_password", "")), str(request.data.get("new_password", "")))
    login(request, request.user, backend="django.contrib.auth.backends.ModelBackend")  # keep session after hash change
    return Response({"detail": "Senha alterada com sucesso."})


@api_view(["POST"])
@scoped("login")
def delete_account(request):
    services.delete_account(request.user, str(request.data.get("password", "")))
    logout(request)
    return Response(status=204)


# -- LinkedIn ----------------------------------------------------------------------------
@api_view(["GET"])
def linkedin_status(request):
    return Response(linkedin.status_payload(request.user))


@api_view(["POST"])
def linkedin_connect(request):
    """Returns the LinkedIn consent URL; the browser goes there and comes back to the callback."""
    if not linkedin.is_configured():
        return Response({"detail": "A integração com o LinkedIn não está disponível."}, status=503)
    return Response({"url": linkedin.authorization_url(request)})


@api_view(["DELETE"])
def linkedin_disconnect(request):
    LinkedInAccount.objects.filter(user=request.user).delete()
    return Response(status=204)


def _back_to_settings(result: str) -> HttpResponseRedirect:
    return HttpResponseRedirect(f"{settings.FRONTEND_URL}/configuracoes?{urlencode({'linkedin': result})}")


def linkedin_callback(request):
    """LinkedIn redirects the browser here (plain Django view: it answers with a redirect, not JSON)."""
    expected = linkedin.pop_state(request)
    if not request.user.is_authenticated or not expected:
        return _back_to_settings("error")
    if not secrets.compare_digest(str(request.GET.get("state", "")), expected):
        return _back_to_settings("error")
    if request.GET.get("error"):
        return _back_to_settings("cancelled")
    code = request.GET.get("code")
    if not code:
        return _back_to_settings("error")
    try:
        linkedin.connect(request, code)
    except linkedin.LinkedInError:
        return _back_to_settings("error")
    return _back_to_settings("connected")
