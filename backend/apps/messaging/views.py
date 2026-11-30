from datetime import datetime, timezone

from django.contrib.auth import get_user_model
from django.db.models import Count, IntegerField, OuterRef, Prefetch, Subquery, Value
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from rest_framework.decorators import api_view
from rest_framework.response import Response

from apps.core.throttles import scoped
from apps.jobs.models import Job
from apps.social.serializers import author_payload

from . import services
from .models import Conversation, ConversationParticipant, Message

User = get_user_model()
USER_RELATED = ("user__candidate_profile", "user__company_profile")


def _message_payload(m: Message, me) -> dict:
    return {"id": m.id, "body": m.body, "created_at": m.created_at, "sender_id": m.sender_id, "is_mine": m.sender_id == me.id}


EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


def _conversations(user):
    """Conversation list in a fixed number of queries (last message and unread count are subqueries)."""
    last_body = Message.objects.filter(conversation=OuterRef("pk")).order_by("-created_at").values("body")[:1]
    last_sender = Message.objects.filter(conversation=OuterRef("pk")).order_by("-created_at").values("sender_id")[:1]
    my_last_read = ConversationParticipant.objects.filter(conversation=OuterRef("pk"), user=user).values("last_read_at")[:1]
    unread = (Message.objects.filter(conversation=OuterRef("pk"), created_at__gt=OuterRef("my_last_read")).exclude(sender=user)
              .order_by().values("conversation").annotate(n=Count("id")).values("n"))
    return (Conversation.objects.filter(participants__user=user)
            .prefetch_related(Prefetch("participants", queryset=ConversationParticipant.objects.select_related("user", *USER_RELATED)))
            .select_related("job")
            .annotate(last_body=Subquery(last_body), last_sender=Subquery(last_sender),
                      my_last_read=Coalesce(Subquery(my_last_read), Value(EPOCH)))
            .annotate(unread=Coalesce(Subquery(unread, output_field=IntegerField()), 0)))


def _conversation_payload(c: Conversation, user) -> dict:
    other = services.other_participant(c, user)
    allowed, reason = services.can_message(user, other, conversation_exists=True) if other else (False, "")
    return {
        "id": c.id, "other": author_payload(other) if other else None,
        "job": {"id": c.job.id, "title": c.job.title} if c.job else None,
        "last_message": {"body": (c.last_body or "")[:140], "is_mine": c.last_sender == user.id} if c.last_body else None,
        "last_message_at": c.last_message_at, "unread_count": c.unread,
        "can_send": allowed, "blocked_reason": "" if allowed else reason,
    }


@api_view(["GET", "POST"])
def conversations(request):
    user = request.user
    if request.method == "POST":
        recipient = get_object_or_404(User.objects.select_related("candidate_profile", "company_profile"), pk=request.data.get("user_id"))
        job = None
        if request.data.get("job_id"):
            job = Job.objects.filter(pk=request.data["job_id"], company__user__in=[user, recipient]).first()
        conversation = services.get_or_start(user, recipient, job)
        if request.data.get("body"):
            services.send(conversation, user, str(request.data["body"]))
        return Response(_conversation_payload(_conversations(user).get(pk=conversation.pk), user), status=201)
    qs = _conversations(user).filter(last_message_at__isnull=False).order_by("-last_message_at")[:100]
    return Response({"results": [_conversation_payload(c, user) for c in qs]})


@api_view(["GET"])
def can_message(request, user_id: int):
    recipient = get_object_or_404(User.objects.select_related("candidate_profile", "company_profile"), pk=user_id)
    existing = Conversation.objects.filter(pair_key=services._pair_key(request.user, recipient)).first()
    allowed, reason = services.can_message(request.user, recipient, conversation_exists=existing is not None)
    return Response({"allowed": allowed, "reason": reason, "conversation_id": existing.id if existing else None})


@api_view(["GET"])
def conversation_detail(request, pk: int):
    c = get_object_or_404(_conversations(request.user), pk=pk)
    return Response(_conversation_payload(c, request.user))


@api_view(["GET", "POST"])
@scoped("messages")
def conversation_messages(request, pk: int):
    c = get_object_or_404(Conversation.objects.filter(participants__user=request.user).prefetch_related("participants__user"), pk=pk)
    if request.method == "POST":
        message = services.send(c, request.user, str(request.data.get("body", "")))
        return Response(_message_payload(message, request.user), status=201)
    qs = Message.objects.filter(conversation=c)
    after, before = request.query_params.get("after"), request.query_params.get("before")
    if after and after.isdigit():  # polling: only new messages
        messages = list(qs.filter(id__gt=int(after)).order_by("id")[:200])
    else:
        if before and before.isdigit():
            qs = qs.filter(id__lt=int(before))
        messages = list(qs.order_by("-id")[:50])[::-1]
    if messages:
        services.mark_read(c, request.user)
    return Response({"results": [_message_payload(m, request.user) for m in messages],
                     "has_more": bool(messages) and not after and qs.filter(id__lt=messages[0].id).exists()})


@api_view(["POST"])
def conversation_read(request, pk: int):
    c = get_object_or_404(Conversation.objects.filter(participants__user=request.user), pk=pk)
    services.mark_read(c, request.user)
    return Response({"ok": True})
