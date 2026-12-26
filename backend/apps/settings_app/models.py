from decimal import Decimal

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q


class LibrarySettings(models.Model):
    """Singleton configuration row editable by Admins via Django Admin."""

    loan_days = models.PositiveSmallIntegerField(
        default=14,
        validators=[MinValueValidator(1)],
        help_text="Number of days a borrowed book may be kept before becoming overdue.",
    )
    max_active_loans = models.PositiveSmallIntegerField(
        default=3,
        validators=[MinValueValidator(1)],
        help_text="Maximum simultaneous active and pending loans allowed per member.",
    )
    max_renewals = models.PositiveSmallIntegerField(
        default=1,
        help_text="Maximum number of times a loan can be renewed when nobody is waiting.",
    )
    fine_per_day = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=Decimal("1.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        help_text="Late fine charged per overdue day (USD).",
    )
    fine_block_limit = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        default=Decimal("10.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        help_text="Unpaid fines strictly above this amount block borrowing and reservations (USD).",
    )
    reservation_hold_hours = models.PositiveSmallIntegerField(
        default=48,
        validators=[MinValueValidator(1)],
        help_text="Hours a returned copy is held for the next member in the reservation queue.",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Library settings"
        verbose_name_plural = "Library settings"
        constraints = [
            models.CheckConstraint(condition=Q(id=1), name="singleton_library_settings"),
            models.CheckConstraint(condition=Q(fine_per_day__gte=0), name="fine_per_day_non_negative"),
            models.CheckConstraint(condition=Q(fine_block_limit__gte=0), name="fine_block_limit_non_negative"),
        ]

    def __str__(self) -> str:
        return "Library Settings"

    def save(self, *args, **kwargs) -> None:
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def load(cls) -> "LibrarySettings":
        defaults = getattr(settings, "LIBRARY_DEFAULTS", {})
        obj, _ = cls.objects.get_or_create(
            pk=1,
            defaults={
                "loan_days": defaults.get("loan_days", 14),
                "max_active_loans": defaults.get("max_active_loans", 3),
                "max_renewals": defaults.get("max_renewals", 1),
                "fine_per_day": defaults.get("fine_per_day", Decimal("1.00")),
                "fine_block_limit": defaults.get("fine_block_limit", Decimal("10.00")),
                "reservation_hold_hours": defaults.get("reservation_hold_hours", 48),
            },
        )
        return obj
