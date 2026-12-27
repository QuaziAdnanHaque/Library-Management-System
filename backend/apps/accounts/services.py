from django.contrib.auth.hashers import make_password
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import (
    LibrarianApplication,
    LibrarianApplicationStatus,
    User,
    UserRole,
)
from apps.core.exceptions import ConflictError, DomainError, InvalidStateTransitionError


def build_token_pair(user: User) -> dict[str, str]:
    refresh = RefreshToken.for_user(user)
    refresh["role"] = user.role
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
    }


@transaction.atomic
def register_member(
    *,
    email: str,
    password: str,
    first_name: str,
    last_name: str,
    phone: str = "",
) -> tuple[User, dict[str, str]]:
    """Self-register a new library member. Always assigns the MEMBER role."""
    normalized_email = User.objects.normalize_email(email).lower()
    if User.objects.filter(email=normalized_email).exists():
        raise DomainError(
            "An account with this email already exists.",
            code="email_already_exists",
            status_code=400,
            details={"email": ["An account with this email already exists."]},
        )

    user = User.objects.create_user(
        email=normalized_email,
        password=password,
        first_name=first_name.strip(),
        last_name=last_name.strip(),
        phone=phone.strip(),
        role=UserRole.MEMBER,
        is_staff=False,
        is_superuser=False,
    )
    tokens = build_token_pair(user)
    return user, tokens


@transaction.atomic
def register_librarian(
    *,
    email: str,
    password: str,
    first_name: str,
    last_name: str,
    phone: str = "",
) -> tuple[User, dict[str, str]]:
    """Self-register a new librarian account immediately without admin approval."""
    normalized_email = User.objects.normalize_email(email).lower()
    if User.objects.filter(email=normalized_email).exists():
        raise DomainError(
            "An account with this email already exists.",
            code="email_already_exists",
            status_code=400,
            details={"email": ["An account with this email already exists."]},
        )

    user = User.objects.create_user(
        email=normalized_email,
        password=password,
        first_name=first_name.strip(),
        last_name=last_name.strip(),
        phone=phone.strip(),
        role=UserRole.LIBRARIAN,
        is_staff=False,
        is_superuser=False,
    )
    tokens = build_token_pair(user)
    return user, tokens


def logout_refresh_token(raw_refresh_token: str) -> None:
    """Blacklist the supplied refresh token."""
    try:
        token = RefreshToken(raw_refresh_token)
        token.blacklist()
    except TokenError as exc:
        raise DomainError(
            "Refresh token is invalid or already blacklisted.",
            code="invalid_refresh_token",
            status_code=400,
        ) from exc


@transaction.atomic
def submit_librarian_application(
    *,
    email: str,
    password: str,
    first_name: str,
    last_name: str,
    phone: str = "",
    reason: str = "",
) -> LibrarianApplication:
    """Submit a pending librarian account request for admin approval."""
    normalized_email = User.objects.normalize_email(email).lower()
    if User.objects.filter(email=normalized_email).exists():
        raise ConflictError(
            "An account with this email already exists.",
            code="email_already_exists",
            details={"email": ["An account with this email already exists."]},
        )
    if LibrarianApplication.objects.filter(
        email=normalized_email,
        status=LibrarianApplicationStatus.PENDING,
    ).exists():
        raise ConflictError(
            "A pending librarian application already exists for this email.",
            code="application_already_pending",
            details={"email": ["A pending librarian application already exists for this email."]},
        )
    try:
        return LibrarianApplication.objects.create(
            email=normalized_email,
            first_name=first_name.strip(),
            last_name=last_name.strip(),
            phone=phone.strip(),
            reason=reason.strip(),
            password_hash=make_password(password),
            status=LibrarianApplicationStatus.PENDING,
        )
    except IntegrityError as exc:
        raise ConflictError(
            "A pending librarian application already exists for this email.",
            code="application_already_pending",
        ) from exc


@transaction.atomic
def approve_librarian_application(
    *,
    application_id: int,
    admin_user: User,
    review_notes: str = "",
) -> LibrarianApplication:
    if admin_user.role != UserRole.ADMIN:
        raise DomainError("Only administrators can approve librarian applications.", code="permission_denied", status_code=403)

    app = LibrarianApplication.objects.select_for_update().filter(pk=application_id).first()
    if app is None:
        raise DomainError("Application not found.", code="not_found", status_code=404)
    if app.status != LibrarianApplicationStatus.PENDING:
        raise InvalidStateTransitionError(
            f"Only pending applications can be approved (current status: {app.status})."
        )
    if User.objects.filter(email=app.email).exists():
        raise ConflictError(
            "A user account with this email already exists.",
            code="email_already_exists",
        )

    user = User(
        email=app.email,
        first_name=app.first_name,
        last_name=app.last_name,
        phone=app.phone,
        role=UserRole.LIBRARIAN,
        is_staff=False,
        is_superuser=False,
        is_active=True,
        password=app.password_hash,
    )
    user.save()

    app.status = LibrarianApplicationStatus.APPROVED
    app.reviewed_by = admin_user
    app.reviewed_at = timezone.now()
    app.review_notes = review_notes.strip()
    app.created_user = user
    app.save(update_fields=["status", "reviewed_by", "reviewed_at", "review_notes", "created_user"])
    return app


@transaction.atomic
def reject_librarian_application(
    *,
    application_id: int,
    admin_user: User,
    review_notes: str = "",
) -> LibrarianApplication:
    if admin_user.role != UserRole.ADMIN:
        raise DomainError("Only administrators can reject librarian applications.", code="permission_denied", status_code=403)

    app = LibrarianApplication.objects.select_for_update().filter(pk=application_id).first()
    if app is None:
        raise DomainError("Application not found.", code="not_found", status_code=404)
    if app.status != LibrarianApplicationStatus.PENDING:
        raise InvalidStateTransitionError(
            f"Only pending applications can be rejected (current status: {app.status})."
        )

    app.status = LibrarianApplicationStatus.REJECTED
    app.reviewed_by = admin_user
    app.reviewed_at = timezone.now()
    app.review_notes = review_notes.strip()
    app.save(update_fields=["status", "reviewed_by", "reviewed_at", "review_notes"])
    return app
