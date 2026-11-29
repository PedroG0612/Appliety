import pytest

from apps.social.models import Connection, Post

pytestmark = pytest.mark.django_db


def test_post_crud_and_ownership(make_candidate, make_company, client_for, png_file):
    author, other = make_candidate(), make_company()
    client = client_for(author)
    r = client.post("/api/posts/", {"content": "Olá rede!", "image": png_file()}, format="multipart")
    assert r.status_code == 201 and r.data["image_url"]
    pid = r.data["id"]
    assert client_for(other).patch(f"/api/posts/{pid}/", {"content": "x"}, format="json").status_code == 404
    edited = client.patch(f"/api/posts/{pid}/", {"content": "Editado"}, format="json")
    assert edited.data["content"] == "Editado" and edited.data["edited"]
    feed = client_for(other).get("/api/feed/").data
    assert feed["results"][0]["id"] == pid  # companies see candidate posts too
    assert client.delete(f"/api/posts/{pid}/").status_code == 204
    assert not Post.objects.filter(pk=pid).exists()


def test_companies_can_post(make_company, client_for):
    assert client_for(make_company()).post("/api/posts/", {"content": "Estamos contratando!"}, format="json").status_code == 201


def test_like_is_idempotent_and_counts(make_candidate, client_for):
    author, fan = make_candidate(), make_candidate()
    pid = client_for(author).post("/api/posts/", {"content": "post"}, format="json").data["id"]
    c = client_for(fan)
    c.post(f"/api/posts/{pid}/like/")
    r = c.post(f"/api/posts/{pid}/like/")
    assert r.data["likes_count"] == 1
    assert author.notifications.filter(type="POST_LIKE").count() == 1
    assert c.delete(f"/api/posts/{pid}/like/").data["likes_count"] == 0


def test_comments(make_candidate, client_for):
    author, commenter = make_candidate(), make_candidate()
    pid = client_for(author).post("/api/posts/", {"content": "post"}, format="json").data["id"]
    c = client_for(commenter)
    cid = c.post(f"/api/posts/{pid}/comments/", {"content": "Muito bom"}, format="json").data["id"]
    assert Post.objects.get(pk=pid).comments_count == 1
    assert client_for(author).patch(f"/api/comments/{cid}/", {"content": "x"}, format="json").status_code == 404
    assert c.patch(f"/api/comments/{cid}/", {"content": "Muito bom!"}, format="json").data["edited"]
    assert c.delete(f"/api/comments/{cid}/").status_code == 204
    assert Post.objects.get(pk=pid).comments_count == 0


def test_feed_pagination(make_candidate, client_for):
    c = client_for(make_candidate())
    for i in range(12):
        c.post("/api/posts/", {"content": f"post {i}"}, format="json")
    page1 = c.get("/api/feed/").data
    assert len(page1["results"]) == 10 and page1["next"]
    page2 = c.get(page1["next"]).data
    assert len(page2["results"]) == 2


def test_unverified_user_cannot_post(make_candidate, client_for):
    assert client_for(make_candidate(verified=False)).post("/api/posts/", {"content": "x"}, format="json").status_code == 403


def test_connection_lifecycle(make_candidate, client_for):
    a, b = make_candidate(), make_candidate()
    ca, cb = client_for(a), client_for(b)
    assert ca.post("/api/connections/request/", {"user_id": a.id}, format="json").status_code == 400  # self
    r = ca.post("/api/connections/request/", {"user_id": b.id}, format="json")
    assert r.status_code == 201
    assert ca.post("/api/connections/request/", {"user_id": b.id}, format="json").status_code == 409  # duplicate
    assert cb.post("/api/connections/request/", {"user_id": a.id}, format="json").status_code == 409  # reverse duplicate
    cid = r.data["id"]
    assert ca.post(f"/api/connections/{cid}/accept/").status_code == 400  # only the addressee accepts
    assert cb.post(f"/api/connections/{cid}/accept/").status_code == 200
    assert a.notifications.filter(type="CONNECTION_ACCEPTED").exists()
    assert len(ca.get("/api/connections/").data["results"]) == 1
    assert cb.post(f"/api/connections/{cid}/accept/").status_code == 400  # invalid transition
    assert ca.post(f"/api/connections/{cid}/remove/").status_code == 204
    assert not Connection.objects.filter(pk=cid).exists()


def test_cancel_and_reject(make_candidate, client_for):
    a, b = make_candidate(), make_candidate()
    cid = client_for(a).post("/api/connections/request/", {"user_id": b.id}, format="json").data["id"]
    assert client_for(b).post(f"/api/connections/{cid}/cancel/").status_code == 400
    assert client_for(a).post(f"/api/connections/{cid}/cancel/").status_code == 204
    cid = client_for(a).post("/api/connections/request/", {"user_id": b.id}, format="json").data["id"]
    assert client_for(b).post(f"/api/connections/{cid}/reject/").status_code == 200
    # Only accepted connections count:
    assert client_for(a).get("/api/connections/").data["results"] == []


def test_companies_cannot_connect(make_candidate, make_company, client_for):
    assert client_for(make_company()).post("/api/connections/request/", {"user_id": make_candidate().id}, format="json").status_code == 403
