from typing import Any


class DomainError(Exception):
    """Base exception for service-layer business rule failures."""

    status_code: int = 400
    code: str = "domain_error"
    default_message: str = "The request could not be completed."

    def __init__(
        self,
        message: str | None = None,
        *,
        code: str | None = None,
        status_code: int | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        self.message = message or self.default_message
        if code is not None:
            self.code = code
        if status_code is not None:
            self.status_code = status_code
        self.details = details or {}
        super().__init__(self.message)


class ConflictError(DomainError):
    status_code = 409
    code = "conflict"
    default_message = "The operation conflicts with the current state of the resource."


class InvalidStateTransitionError(ConflictError):
    code = "invalid_state_transition"
    default_message = "This status transition is not allowed."


class AuthenticationError(DomainError):
    status_code = 401
    code = "authentication_failed"
    default_message = "Authentication credentials are invalid."
