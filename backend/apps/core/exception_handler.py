from typing import Any

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

from apps.core.exceptions import DomainError

STATUS_CODE_DEFAULTS = {
    400: "bad_request",
    401: "not_authenticated",
    403: "permission_denied",
    404: "not_found",
    405: "method_not_allowed",
    409: "conflict",
    429: "rate_limit_exceeded",
    500: "internal_error",
}


def _build_error_payload(code: str, message: str, details: Any = None) -> dict[str, Any]:
    return {
        "error": {
            "code": code,
            "message": message,
            "details": details if details is not None else {},
        }
    }


def _extract_validation_message(data: Any) -> str:
    if isinstance(data, dict):
        for field, value in data.items():
            text = _extract_validation_message(value)
            if text:
                if field in ("non_field_errors", "detail"):
                    return text
                return f"{field}: {text}"
    if isinstance(data, list) and data:
        return _extract_validation_message(data[0])
    if data:
        return str(data)
    return "Validation failed."


def custom_exception_handler(exc: Exception, context: dict[str, Any]) -> Response | None:
    if isinstance(exc, DomainError):
        return Response(
            _build_error_payload(exc.code, exc.message, exc.details),
            status=exc.status_code,
        )

    if isinstance(exc, DjangoValidationError):
        details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
        return Response(
            _build_error_payload("validation_error", _extract_validation_message(details), details),
            status=status.HTTP_400_BAD_REQUEST,
        )

    if isinstance(exc, Http404):
        return Response(
            _build_error_payload("not_found", "Resource not found."),
            status=status.HTTP_404_NOT_FOUND,
        )

    if isinstance(exc, DjangoPermissionDenied):
        return Response(
            _build_error_payload("permission_denied", str(exc) or "Permission denied."),
            status=status.HTTP_403_FORBIDDEN,
        )

    response = drf_exception_handler(exc, context)
    if response is None:
        return None

    status_code = response.status_code
    if isinstance(exc, ValidationError):
        details = response.data if isinstance(response.data, dict) else {"non_field_errors": response.data}
        message = _extract_validation_message(response.data)
        code = "validation_error"
    else:
        raw_code = getattr(exc, "default_code", None)
        if isinstance(exc, APIException) and isinstance(response.data, dict) and "code" in response.data:
            raw_code = str(response.data["code"])
        code = str(raw_code or STATUS_CODE_DEFAULTS.get(status_code, "error"))
        if status_code == status.HTTP_429_TOO_MANY_REQUESTS:
            code = "rate_limit_exceeded"
        elif status_code == status.HTTP_401_UNAUTHORIZED and code in ("authentication_failed", "not_authenticated", "token_not_valid"):
            code = str(raw_code)
        detail = response.data.get("detail") if isinstance(response.data, dict) else response.data
        message = str(detail) if detail else "Request failed."
        details = {}

    response.data = _build_error_payload(code, message, details)
    return response
