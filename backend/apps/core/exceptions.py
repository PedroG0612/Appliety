"""Uniform, safe error responses: {"detail": str, "errors": {field: [msg]}}."""
import logging

from django.core.exceptions import PermissionDenied, ValidationError as DjangoValidationError
from django.http import Http404
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_handler

logger = logging.getLogger("appliety")


class ServiceError(Exception):
    """Business-rule violation raised by service functions."""

    def __init__(self, message: str, code: str = "invalid", http_status: int = 400):
        super().__init__(message)
        self.message = message
        self.code = code
        self.http_status = http_status


def exception_handler(exc, context):
    if isinstance(exc, ServiceError):
        return Response({"detail": exc.message, "code": exc.code}, status=exc.http_status)
    if isinstance(exc, DjangoValidationError):
        exc = exceptions.ValidationError(detail=exc.message_dict if hasattr(exc, "message_dict") else exc.messages)
    if isinstance(exc, Http404):
        exc = exceptions.NotFound("Não encontrado.")
    if isinstance(exc, PermissionDenied):
        exc = exceptions.PermissionDenied("Você não tem permissão para esta ação.")

    response = drf_handler(exc, context)
    if response is None:
        logger.exception("Erro não tratado", exc_info=exc)
        return Response(
            {"detail": "Ocorreu um erro inesperado. Tente novamente."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )
    data = response.data
    if isinstance(exc, exceptions.ValidationError):
        if isinstance(data, dict):
            non_field = data.pop("non_field_errors", None)
            detail = non_field[0] if non_field else "Verifique os campos destacados."
            response.data = {"detail": str(detail), "errors": data}
        else:
            response.data = {"detail": str(data[0]) if data else "Dados inválidos.", "errors": {}}
    elif isinstance(exc, exceptions.Throttled):
        response.data = {"detail": "Muitas tentativas. Aguarde alguns minutos e tente novamente."}
    elif isinstance(exc, exceptions.NotAuthenticated):
        response.data = {"detail": "Faça login para continuar."}
    return response
