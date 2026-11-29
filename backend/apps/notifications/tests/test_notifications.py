import pytest

from apps.notifications.models import Notification
from apps.notifications.services import notify

pytestmark = pytest.mark.django_db


def test_list_has_categories_counts_and_filter(make_candidate, client_for):
    user, other = make_candidate(), make_candidate(name="Outra Pessoa")
    notify(user, Notification.Type.MESSAGE, "Nova mensagem", actor=other)
    notify(user, Notification.Type.CONNECTION_REQUEST, "Convite", actor=other)
    notify(user, Notification.Type.APPLICATION_STATUS, "Atualização")
    Notification.objects.filter(recipient=user, type=Notification.Type.APPLICATION_STATUS).update(read_at="2026-01-01T00:00:00Z")

    data = client_for(user).get("/api/notifications/").data
    assert data["counts"] == {"all": 3, "unread": 2, "applications": 1, "connections": 1, "messages": 1, "social": 0, "recommendations": 0}
    message = next(n for n in data["results"] if n["type"] == "MESSAGE")
    assert message["category"] == "messages" and message["actor"]["name"] == "Outra Pessoa"

    only_connections = client_for(user).get("/api/notifications/", {"category": "connections"}).data["results"]
    assert [n["type"] for n in only_connections] == ["CONNECTION_REQUEST"]


def test_preferences_mute_categories_but_not_critical_notices(make_candidate, client_for):
    user = make_candidate()
    client = client_for(user)
    assert client.get("/api/notifications/preferences/").data["messages"] is True

    assert client.patch("/api/notifications/preferences/", {"messages": "no"}, format="json").status_code == 400
    r = client.patch("/api/notifications/preferences/", {"messages": False}, format="json")
    assert r.status_code == 200 and r.data["messages"] is False and r.data["applications"] is True

    assert notify(user, Notification.Type.MESSAGE, "Nova mensagem") is None
    assert notify(user, Notification.Type.APPLICATION_STATUS, "Atualização") is not None
    assert notify(user, Notification.Type.MODERATION, "Aviso") is not None  # never muted


def test_preferences_are_per_user(make_candidate, client_for):
    a, b = make_candidate(), make_candidate()
    client_for(a).patch("/api/notifications/preferences/", {"connections": False}, format="json")
    assert client_for(b).get("/api/notifications/preferences/").data["connections"] is True
    assert notify(b, Notification.Type.CONNECTION_REQUEST, "Convite") is not None
