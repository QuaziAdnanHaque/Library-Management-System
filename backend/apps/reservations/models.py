from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.catalog.models import Book, BookCopy


class ReservationStatus(models.TextChoices):
    WAITING = "waiting", "Waiting"
    READY = "ready", "Ready for pickup"
    FULFILLED = "fulfilled", "Fulfilled"
    EXPIRED = "expired", "Expired"
    CANCELLED = "cancelled", "Cancelled"


class Reservation(models.Model):
    book = models.ForeignKey(Book, on_delete=models.PROTECT, related_name="reservations")
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="reservations")
    copy = models.ForeignKey(
        BookCopy,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reservations",
    )
    status = models.CharField(
        max_length=20,
        choices=ReservationStatus.choices,
        default=ReservationStatus.WAITING,
        db_index=True,
    )
    created_at = models.DateTimeField(default=timezone.now)
    ready_at = models.DateTimeField(null=True, blank=True)
    hold_expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    fulfilled_at = models.DateTimeField(null=True, blank=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["created_at", "id"]
        indexes = [
            models.Index(fields=["book", "status", "created_at", "id"], name="idx_res_fifo_queue"),
            models.Index(fields=["status", "hold_expires_at"], name="idx_res_expiry"),
            models.Index(fields=["member", "status"], name="idx_res_member_status"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["copy"],
                condition=Q(status=ReservationStatus.READY),
                name="unique_ready_reservation_per_copy",
            ),
            models.UniqueConstraint(
                fields=["member", "book"],
                condition=Q(status__in=[ReservationStatus.WAITING, ReservationStatus.READY]),
                name="unique_open_reservation_per_member_book",
            ),
        ]

    def __str__(self) -> str:
        return f"Reservation #{self.pk} — {self.book.title} ({self.status})"
