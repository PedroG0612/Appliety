"""Transactional emails. Works with the console backend and with SMTP unchanged."""
import logging

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string

logger = logging.getLogger("appliety")


def _send(to: str, subject: str, template: str, context: dict) -> None:
    context = {**context, "frontend_url": settings.FRONTEND_URL}
    text = render_to_string(f"emails/{template}.txt", context)
    html = render_to_string(f"emails/{template}.html", context)
    message = EmailMultiAlternatives(subject, text, settings.DEFAULT_FROM_EMAIL, [to])
    message.attach_alternative(html, "text/html")
    try:
        message.send(fail_silently=False)
    except Exception:  # SMTP failures must not leak details or break the request
        logger.exception("Falha ao enviar e-mail '%s'", template)


def send_confirmation(user, raw_token: str) -> None:
    hours = int(settings.EMAIL_CONFIRMATION_TTL.total_seconds() // 3600)
    _send(
        user.email, "Confirme seu e-mail na Appliety", "confirm_email",
        {"name": user.display_name, "link": f"{settings.FRONTEND_URL}/confirmar-email?token={raw_token}", "hours": hours},
    )


def send_password_reset(user, raw_token: str) -> None:
    hours = int(settings.PASSWORD_RESET_TTL.total_seconds() // 3600)
    _send(
        user.email, "Redefinição de senha da Appliety", "reset_password",
        {"name": user.display_name, "link": f"{settings.FRONTEND_URL}/redefinir-senha?token={raw_token}", "hours": hours},
    )
