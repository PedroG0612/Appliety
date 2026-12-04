from datetime import timedelta
from unittest import mock
from urllib.parse import parse_qs, urlparse

import pytest
import requests
from django.utils import timezone

from apps.accounts import linkedin
from apps.accounts.models import LinkedInAccount

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def _linkedin_app(settings):
    settings.LINKEDIN_CLIENT_ID = "client-id"
    settings.LINKEDIN_CLIENT_SECRET = "client-secret"
    settings.LINKEDIN_REDIRECT_URI = "https://appliety.test/api/linkedin/callback/"
    settings.FRONTEND_URL = "https://appliety.test"


def _response(status, json=None, text=""):
    r = mock.Mock(status_code=status, text=text)
    r.json.return_value = json or {}
    return r


def _connected(user, expires_in=timedelta(days=30)):
    return LinkedInAccount.objects.create(
        user=user, member_id="abc123", name="Ana LinkedIn",
        access_token_encrypted=linkedin.encrypt_token("token-xyz"), expires_at=timezone.now() + expires_in,
    )


def test_token_is_encrypted_at_rest(make_candidate):
    account = _connected(make_candidate())
    assert "token-xyz" not in account.access_token_encrypted
    assert linkedin.decrypt_token(account.access_token_encrypted) == "token-xyz"
    assert linkedin.decrypt_token("garbage") is None


def test_status_never_exposes_the_token(make_candidate, client_for):
    user = make_candidate()
    assert client_for(user).get("/api/linkedin/").data == {
        "available": True, "connected": False, "expired": False, "name": "", "expires_at": None}
    _connected(user)
    data = client_for(user).get("/api/linkedin/").data
    assert data["connected"] and data["name"] == "Ana LinkedIn" and not data["expired"]
    assert "token" not in str(data)


def test_status_unavailable_without_credentials(make_candidate, client_for, settings):
    settings.LINKEDIN_CLIENT_ID = ""
    client = client_for(make_candidate())
    assert client.get("/api/linkedin/").data["available"] is False
    assert client.post("/api/linkedin/connect/").status_code == 503


@mock.patch("apps.accounts.linkedin.requests.get")
@mock.patch("apps.accounts.linkedin.requests.post")
def test_full_oauth_flow(post, get, make_candidate, client):
    user = make_candidate()
    client.force_login(user)
    url = client.post("/api/linkedin/connect/").json()["url"]
    query = parse_qs(urlparse(url).query)
    assert query["scope"] == ["openid profile w_member_social"]
    assert query["redirect_uri"] == ["https://appliety.test/api/linkedin/callback/"]
    state = query["state"][0]

    post.return_value = _response(200, {"access_token": "tok", "expires_in": 5184000, "scope": "openid,profile,w_member_social"})
    get.return_value = _response(200, {"sub": "member-1", "name": "Ana"})
    r = client.get("/api/linkedin/callback/", {"code": "the-code", "state": state})
    assert r.status_code == 302 and r["Location"] == "https://appliety.test/configuracoes?linkedin=connected"
    account = LinkedInAccount.objects.get(user=user)
    assert account.member_id == "member-1" and linkedin.decrypt_token(account.access_token_encrypted) == "tok"
    assert post.call_args.kwargs["data"]["code"] == "the-code"


@mock.patch("apps.accounts.linkedin.requests.post")
def test_callback_rejects_wrong_state(post, make_candidate, client):
    client.force_login(make_candidate())
    client.post("/api/linkedin/connect/")
    r = client.get("/api/linkedin/callback/", {"code": "c", "state": "forged"})
    assert r["Location"].endswith("linkedin=error")
    post.assert_not_called()
    assert not LinkedInAccount.objects.exists()


def test_callback_when_user_cancels(make_candidate, client):
    client.force_login(make_candidate())
    state = parse_qs(urlparse(client.post("/api/linkedin/connect/").json()["url"]).query)["state"][0]
    r = client.get("/api/linkedin/callback/", {"error": "user_cancelled_authorize", "state": state})
    assert r["Location"].endswith("linkedin=cancelled")


@mock.patch("apps.accounts.linkedin.requests.get")
@mock.patch("apps.accounts.linkedin.requests.post")
def test_callback_requires_publish_permission(post, get, make_candidate, client):
    client.force_login(make_candidate())
    state = parse_qs(urlparse(client.post("/api/linkedin/connect/").json()["url"]).query)["state"][0]
    post.return_value = _response(200, {"access_token": "tok", "expires_in": 100, "scope": "openid,profile"})
    r = client.get("/api/linkedin/callback/", {"code": "c", "state": state})
    assert r["Location"].endswith("linkedin=error")
    assert not LinkedInAccount.objects.exists()


def test_disconnect(make_candidate, client_for):
    user = make_candidate()
    _connected(user)
    assert client_for(user).delete("/api/linkedin/disconnect/").status_code == 204
    assert not LinkedInAccount.objects.filter(user=user).exists()


@mock.patch("apps.accounts.linkedin.requests.post")
def test_post_shared_on_linkedin(post, make_candidate, client_for):
    user = make_candidate()
    _connected(user)
    post.return_value = _response(201)
    r = client_for(user).post("/api/posts/", {"content": "Olá rede!", "share_linkedin": "true"}, format="multipart")
    assert r.status_code == 201 and r.data["linkedin"] == {"status": "shared", "detail": ""}
    body = post.call_args.kwargs["json"]
    assert body["author"] == "urn:li:person:abc123"
    assert body["specificContent"]["com.linkedin.ugc.ShareContent"]["shareCommentary"]["text"] == "Olá rede!"
    assert post.call_args.kwargs["headers"]["Authorization"] == "Bearer token-xyz"


@mock.patch("apps.accounts.linkedin.requests.post")
def test_post_without_flag_does_not_call_linkedin(post, make_candidate, client_for):
    user = make_candidate()
    _connected(user)
    r = client_for(user).post("/api/posts/", {"content": "Só aqui"}, format="json")
    assert r.status_code == 201 and "linkedin" not in r.data
    post.assert_not_called()


@mock.patch("apps.accounts.linkedin.requests.post")
def test_linkedin_failure_keeps_the_appliety_post(post, make_candidate, client_for):
    user = make_candidate()
    _connected(user)
    post.side_effect = requests.Timeout()
    r = client_for(user).post("/api/posts/", {"content": "Post", "share_linkedin": True}, format="json")
    assert r.status_code == 201 and r.data["linkedin"]["status"] == "failed"
    assert user.posts.count() == 1


@mock.patch("apps.accounts.linkedin.requests.post")
def test_revoked_token_marks_connection_expired(post, make_candidate, client_for):
    user = make_candidate()
    _connected(user)
    post.return_value = _response(401)
    r = client_for(user).post("/api/posts/", {"content": "Post", "share_linkedin": True}, format="json")
    assert r.data["linkedin"]["status"] == "expired"
    assert client_for(user).get("/api/linkedin/").data["expired"] is True


def test_share_when_not_connected_or_expired(make_candidate, client_for):
    user = make_candidate()
    r = client_for(user).post("/api/posts/", {"content": "Post", "share_linkedin": True}, format="json")
    assert r.data["linkedin"]["status"] == "not_connected"
    _connected(user, expires_in=timedelta(days=-1))
    r = client_for(user).post("/api/posts/", {"content": "Post", "share_linkedin": True}, format="json")
    assert r.data["linkedin"]["status"] == "expired"
