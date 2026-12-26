from django.db import transaction
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import User, UserRole
from apps.core.exceptions import DomainError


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
