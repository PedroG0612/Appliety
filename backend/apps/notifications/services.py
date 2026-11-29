from .models import Notification


def notify(recipient, type_: str, title: str, body: str = "", link: str = "", actor=None) -> Notification | None:
    """Create a notification for a real event. Never notifies a user about their own action."""
    if recipient is None or (actor is not None and actor.pk == recipient.pk) or not recipient.is_active:
        return None
    return Notification.objects.create(
        recipient=recipient, actor=actor, type=type_, title=title[:160], body=body[:300], link=link[:200]
    )
