from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from apps.core.exceptions import ServiceError
from apps.jobs.models import Application
from apps.notifications.models import Notification
from apps.notifications.services import notify
from apps.profiles.access import are_connected
from apps.profiles.models import CandidateProfile
from apps.social.models import Connection

from .models import Conversation, ConversationParticipant, Message


def _candidate_open_to_companies(profile: CandidateProfile) -> bool:
    return profile.open_to_recommendations and profile.visibility != CandidateProfile.Visibility.PRIVATE


def can_message(sender, recipient, conversation_exists: bool = False) -> tuple[bool, str]:
    if not recipient.is_active or sender.id == recipient.id:
        return False, "Destinatário indisponível."
    if sender.is_platform_admin or recipient.is_platform_admin:
        return False, "Mensagens com a administração não são suportadas."
    if sender.is_candidate and recipient.is_candidate:
        if are_connected(sender.id, recipient.id):
            return True, ""
        return False, "Você só pode enviar mensagens para suas conexões."
    if sender.is_company and recipient.is_candidate:
        if conversation_exists or Application.objects.filter(job__company__user=sender, candidate__user=recipient).exists():
            return True, ""
        if _candidate_open_to_companies(recipient.candidate_profile):
            return True, ""
        return False, "Este candidato não aceita contato de empresas no momento."
    if sender.is_candidate and recipient.is_company:
        if conversation_exists or Application.objects.filter(job__company__user=recipient, candidate__user=sender).exists():
            return True, ""
        return False, "Você pode falar com empresas para as quais se candidatou ou que entraram em contato com você."
    return False, "Mensagens entre empresas não são suportadas."


def _pair_key(a, b) -> str:
    return Connection.make_pair_key(a.id, b.id)


@transaction.atomic
def get_or_start(sender, recipient, job=None) -> Conversation:
    conversation = Conversation.objects.filter(pair_key=_pair_key(sender, recipient)).first()
    allowed, reason = can_message(sender, recipient, conversation_exists=conversation is not None)
    if not allowed:
        raise ServiceError(reason, code="messaging_not_allowed", http_status=403)
    if conversation is None:
        conversation, created = Conversation.objects.get_or_create(pair_key=_pair_key(sender, recipient), defaults={"job": job})
        if created:
            ConversationParticipant.objects.bulk_create([
                ConversationParticipant(conversation=conversation, user=sender),
                ConversationParticipant(conversation=conversation, user=recipient),
            ])
    return conversation


def other_participant(conversation: Conversation, user):
    for part in conversation.participants.all():
        if part.user_id != user.id:
            return part.user
    return None


@transaction.atomic
def send(conversation: Conversation, sender, body: str) -> Message:
    body = (body or "").strip()
    if not body:
        raise ServiceError("Escreva uma mensagem.")
    if len(body) > 4000:
        raise ServiceError("A mensagem pode ter no máximo 4000 caracteres.")
    me = conversation.participants.select_for_update().filter(user=sender).first()
    if me is None:
        raise ServiceError("Conversa não encontrada.", http_status=404)
    recipient = other_participant(conversation, sender)
    allowed, reason = can_message(sender, recipient, conversation_exists=True)
    if not allowed:
        raise ServiceError(reason, code="messaging_not_allowed", http_status=403)
    recipient_part = conversation.participants.get(user=recipient)
    pending = Message.objects.filter(conversation=conversation, sender=sender)
    if recipient_part.last_read_at:
        pending = pending.filter(created_at__gt=recipient_part.last_read_at)
    had_unread = pending.exists()
    message = Message.objects.create(conversation=conversation, sender=sender, body=body)
    conversation.last_message_at = message.created_at
    conversation.save(update_fields=["last_message_at"])
    me.last_read_at = message.created_at
    me.save(update_fields=["last_read_at"])
    if not had_unread:  # one notification per unread streak, not per message
        notify(recipient, Notification.Type.MESSAGE, f"Nova mensagem de {sender.display_name}", body[:140],
               f"/mensagens/{conversation.id}", actor=sender)
    return message


def mark_read(conversation: Conversation, user) -> None:
    ConversationParticipant.objects.filter(conversation=conversation, user=user).update(last_read_at=timezone.now())
    Notification.objects.filter(recipient=user, type=Notification.Type.MESSAGE, link=f"/mensagens/{conversation.id}",
                                read_at__isnull=True).update(read_at=timezone.now())


def unread_conversations_count(user) -> int:
    newer = Message.objects.filter(conversation=OuterRef("conversation"), created_at__gt=OuterRef("last_read_at")).exclude(sender=user)
    any_msg = Message.objects.filter(conversation=OuterRef("conversation")).exclude(sender=user)
    return (
        ConversationParticipant.objects.filter(user=user)
        .annotate(has_newer=Exists(newer), has_any=Exists(any_msg))
        .filter(Q(has_newer=True) | Q(last_read_at__isnull=True, has_any=True))
        .count()
    )
