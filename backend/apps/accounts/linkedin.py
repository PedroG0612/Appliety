"""LinkedIn integration: connect an account (OAuth 2.0) and share feed posts on it.

Uses LinkedIn's self-serve products "Sign In with LinkedIn using OpenID Connect"
(scopes ``openid profile``, to learn the member id) and "Share on LinkedIn"
(scope ``w_member_social``, to publish). Only the post text is shared.
"""
from __future__ import annotations

import base64
import hashlib
import logging
import secrets
from dataclasses import dataclass
from datetime import timedelta
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.utils import timezone

from .models import LinkedInAccount, User

logger = logging.getLogger("appliety")

AUTHORIZE_URL = "https://www.linkedin.com/oauth/v2/authorization"
TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken"
USERINFO_URL = "https://api.linkedin.com/v2/userinfo"
UGC_POSTS_URL = "https://api.linkedin.com/v2/ugcPosts"
SCOPES = "openid profile w_member_social"
TIMEOUT_SECONDS = 10
SESSION_STATE_KEY = "linkedin_oauth_state"
MAX_COMMENTARY = 3000


class LinkedInError(Exception):
    """A LinkedIn call failed. ``message`` is safe to show to the user."""

    def __init__(self, message: str):
        super().__init__(message)
        self.message = message


def is_configured() -> bool:
    return bool(settings.LINKEDIN_CLIENT_ID and settings.LINKEDIN_CLIENT_SECRET)


# -- token encryption --------------------------------------------------------------------
def _fernet():
    # Imported here so a missing package can only break LinkedIn, never the whole API.
    from cryptography.fernet import Fernet

    # Key derived from SECRET_KEY: rotating SECRET_KEY just means users reconnect LinkedIn.
    digest = hashlib.sha256(f"appliety-linkedin-token:{settings.SECRET_KEY}".encode()).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_token(token: str) -> str:
    return _fernet().encrypt(token.encode()).decode()


def decrypt_token(value: str) -> str | None:
    from cryptography.fernet import InvalidToken

    try:
        return _fernet().decrypt(value.encode()).decode()
    except InvalidToken:
        return None


# -- OAuth -------------------------------------------------------------------------------
def redirect_uri(request) -> str:
    return settings.LINKEDIN_REDIRECT_URI or request.build_absolute_uri("/api/linkedin/callback/")


def authorization_url(request) -> str:
    state = secrets.token_urlsafe(24)
    request.session[SESSION_STATE_KEY] = state
    query = {
        "response_type": "code",
        "client_id": settings.LINKEDIN_CLIENT_ID,
        "redirect_uri": redirect_uri(request),
        "state": state,
        "scope": SCOPES,
    }
    return f"{AUTHORIZE_URL}?{urlencode(query)}"


def pop_state(request) -> str | None:
    return request.session.pop(SESSION_STATE_KEY, None)


def exchange_code(request, code: str) -> tuple[str, int]:
    try:
        r = requests.post(TOKEN_URL, data={
            "grant_type": "authorization_code",
            "code": code,
            "client_id": settings.LINKEDIN_CLIENT_ID,
            "client_secret": settings.LINKEDIN_CLIENT_SECRET,
            "redirect_uri": redirect_uri(request),
        }, timeout=TIMEOUT_SECONDS)
    except requests.RequestException as exc:
        raise LinkedInError("Não foi possível falar com o LinkedIn. Tente novamente.") from exc
    if r.status_code != 200:
        logger.warning("LinkedIn token exchange failed: HTTP %s", r.status_code)
        raise LinkedInError("O LinkedIn recusou a conexão. Tente novamente.")
    data = r.json()
    if "w_member_social" not in data.get("scope", "").replace(",", " ").split():
        raise LinkedInError("A permissão para publicar no LinkedIn não foi concedida.")
    return data["access_token"], int(data.get("expires_in", 60 * 24 * 3600))


def fetch_member(access_token: str) -> tuple[str, str]:
    try:
        r = requests.get(USERINFO_URL, headers={"Authorization": f"Bearer {access_token}"}, timeout=TIMEOUT_SECONDS)
    except requests.RequestException as exc:
        raise LinkedInError("Não foi possível falar com o LinkedIn. Tente novamente.") from exc
    if r.status_code != 200:
        logger.warning("LinkedIn userinfo failed: HTTP %s", r.status_code)
        raise LinkedInError("Não foi possível ler seu perfil do LinkedIn.")
    data = r.json()
    return data["sub"], data.get("name", "")[:150]


def connect(request, code: str) -> LinkedInAccount:
    token, expires_in = exchange_code(request, code)
    member_id, name = fetch_member(token)
    account, _ = LinkedInAccount.objects.update_or_create(
        user=request.user,
        defaults={
            "member_id": member_id,
            "name": name,
            "access_token_encrypted": encrypt_token(token),
            "expires_at": timezone.now() + timedelta(seconds=expires_in),
        },
    )
    return account


def status_payload(user: User) -> dict:
    account = LinkedInAccount.objects.filter(user=user).first()
    return {
        "available": is_configured(),
        "connected": account is not None,
        "expired": bool(account and account.is_expired),
        "name": account.name if account else "",
        "expires_at": account.expires_at if account else None,
    }


# -- sharing -----------------------------------------------------------------------------
@dataclass
class ShareResult:
    status: str  # "shared" | "failed" | "not_connected" | "expired"
    detail: str = ""

    def as_dict(self) -> dict:
        return {"status": self.status, "detail": self.detail}


def share_text(user: User, text: str) -> ShareResult:
    """Publish ``text`` on the user's LinkedIn. Never raises: the Appliety post already exists."""
    account = LinkedInAccount.objects.filter(user=user).first()
    if account is None or not is_configured():
        return ShareResult("not_connected", "Conecte sua conta do LinkedIn em Configurações.")
    token = decrypt_token(account.access_token_encrypted)
    if account.is_expired or token is None:
        return ShareResult("expired", "Sua conexão com o LinkedIn expirou. Conecte novamente em Configurações.")
    body = {
        "author": f"urn:li:person:{account.member_id}",
        "lifecycleState": "PUBLISHED",
        "specificContent": {
            "com.linkedin.ugc.ShareContent": {
                "shareCommentary": {"text": text[:MAX_COMMENTARY]},
                "shareMediaCategory": "NONE",
            }
        },
        "visibility": {"com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC"},
    }
    headers = {"Authorization": f"Bearer {token}", "X-Restli-Protocol-Version": "2.0.0"}
    try:
        r = requests.post(UGC_POSTS_URL, json=body, headers=headers, timeout=TIMEOUT_SECONDS)
    except requests.RequestException:
        logger.warning("LinkedIn share failed: network error", exc_info=True)
        return ShareResult("failed", "Não foi possível falar com o LinkedIn. Sua publicação foi feita só no Appliety.")
    if r.status_code == 201:
        return ShareResult("shared")
    if r.status_code == 401:
        # Token revoked on LinkedIn's side: make the user reconnect.
        LinkedInAccount.objects.filter(pk=account.pk).update(expires_at=timezone.now())
        return ShareResult("expired", "Sua conexão com o LinkedIn expirou. Conecte novamente em Configurações.")
    logger.warning("LinkedIn share failed: HTTP %s %s", r.status_code, r.text[:300])
    return ShareResult("failed", "O LinkedIn recusou a publicação. Ela foi feita só no Appliety.")
