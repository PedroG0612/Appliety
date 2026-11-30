from .models import Notification, NotificationPreference


def notify(recipient, type_: str, title: str, body: str = "", link: str = "", actor=None) -> Notification | None:
    """Create a notification for a real event.

    Never notifies a user about their own action, and respects the categories the
    recipient muted (verification and moderation notices are always delivered).
    """
    if recipient is None or (actor is not None and actor.pk == recipient.pk) or not recipient.is_active:
        return None
    pref = NotificationPreference.objects.filter(user=recipient).first()
    if pref is not None and not pref.allows(type_):
        return None
    return Notification.objects.create(
        recipient=recipient, actor=actor, type=type_, title=title[:160], body=body[:300], link=link[:200]
    )
