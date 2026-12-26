import uuid

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.utils import timezone


def generate_membership_number() -> str:
    return f"MEM-{uuid.uuid4().hex[:8].upper()}"


class UserRole(models.TextChoices):
    MEMBER = "member", "Member"
    LIBRARIAN = "librarian", "Librarian"
    ADMIN = "admin", "Admin"


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create_user(self, email: str, password: str | None, **extra_fields):
        if not email:
            raise ValueError("An email address is required.")
        email = self.normalize_email(email).lower()
        role = extra_fields.get("role", UserRole.MEMBER)
        if role == UserRole.MEMBER and not extra_fields.get("membership_number"):
            extra_fields["membership_number"] = generate_membership_number()
        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, email: str, password: str | None = None, **extra_fields):
        extra_fields.setdefault("role", UserRole.MEMBER)
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        return self._create_user(email, password, **extra_fields)

    def create_superuser(self, email: str, password: str | None = None, **extra_fields):
        extra_fields["role"] = UserRole.ADMIN
        extra_fields["is_staff"] = True
        extra_fields["is_superuser"] = True
        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")
        return self._create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    """Custom user model with email login and explicit library roles."""

    email = models.EmailField(unique=True, db_index=True)
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    role = models.CharField(
        max_length=20,
        choices=UserRole.choices,
        default=UserRole.MEMBER,
        db_index=True,
    )
    membership_number = models.CharField(max_length=20, unique=True, null=True, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["first_name", "last_name"]

    class Meta:
        ordering = ["-date_joined"]
        indexes = [
            models.Index(fields=["role", "is_active"], name="idx_user_role_active"),
        ]

    def __str__(self) -> str:
        return f"{self.get_full_name()} ({self.email})"

    def get_full_name(self) -> str:
        full_name = f"{self.first_name} {self.last_name}".strip()
        return full_name or self.email

    def get_short_name(self) -> str:
        return self.first_name or self.email

    @property
    def is_member(self) -> bool:
        return self.role == UserRole.MEMBER

    @property
    def is_librarian(self) -> bool:
        return self.role == UserRole.LIBRARIAN

    @property
    def is_admin_role(self) -> bool:
        return self.role == UserRole.ADMIN


class LibrarianApplicationStatus(models.TextChoices):
    PENDING = "pending", "Pending review"
    APPROVED = "approved", "Approved"
    REJECTED = "rejected", "Rejected"


class LibrarianApplication(models.Model):
    """Self-signup request for a librarian account requiring admin approval."""

    email = models.EmailField(db_index=True)
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    phone = models.CharField(max_length=30, blank=True)
    reason = models.TextField(blank=True, help_text="Optional note or staff ID for the administrator.")
    password_hash = models.CharField(max_length=128)
    status = models.CharField(
        max_length=20,
        choices=LibrarianApplicationStatus.choices,
        default=LibrarianApplicationStatus.PENDING,
        db_index=True,
    )
    review_notes = models.TextField(blank=True)
    reviewed_by = models.ForeignKey(
        User,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reviewed_librarian_applications",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_user = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="source_librarian_application",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["email"],
                condition=models.Q(status=LibrarianApplicationStatus.PENDING),
                name="unique_pending_librarian_app_email",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.email} ({self.status})"

    def get_full_name(self) -> str:
        return f"{self.first_name} {self.last_name}".strip() or self.email
