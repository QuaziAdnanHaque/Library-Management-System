from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.catalog.models import Book, BookCopy, CopyCondition


class LoanStatus(models.TextChoices):
    REQUESTED = "requested", "Requested"
    ACTIVE = "active", "Active"
    RETURNED = "returned", "Returned"
    REJECTED = "rejected", "Rejected"
    CANCELLED = "cancelled", "Cancelled"


class Loan(models.Model):
    book = models.ForeignKey(Book, on_delete=models.PROTECT, related_name="loans")
    copy = models.ForeignKey(BookCopy, on_delete=models.PROTECT, null=True, blank=True, related_name="loans")
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="loans")
    status = models.CharField(max_length=20, choices=LoanStatus.choices, default=LoanStatus.REQUESTED, db_index=True)

    requested_at = models.DateTimeField(default=timezone.now)
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="issued_loans",
    )
    issued_at = models.DateTimeField(null=True, blank=True)
    due_date = models.DateField(null=True, blank=True, db_index=True)
    renewal_count = models.PositiveSmallIntegerField(default=0)
    renewed_at = models.DateTimeField(null=True, blank=True)

    returned_at = models.DateTimeField(null=True, blank=True)
    received_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="received_loans",
    )
    return_condition = models.CharField(max_length=20, choices=CopyCondition.choices, blank=True)
    early_return_requested_at = models.DateTimeField(null=True, blank=True, db_index=True)
    early_return_note = models.TextField(blank=True)
    notes = models.TextField(blank=True)
    rejection_reason = models.TextField(blank=True)

    class Meta:
        ordering = ["-requested_at", "-id"]
        indexes = [
            models.Index(fields=["status", "due_date"], name="idx_loan_status_due"),
            models.Index(fields=["member", "status"], name="idx_loan_member_status"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["copy"],
                condition=Q(status=LoanStatus.ACTIVE),
                name="unique_active_loan_per_copy",
            ),
            models.UniqueConstraint(
                fields=["member", "book"],
                condition=Q(status__in=[LoanStatus.REQUESTED, LoanStatus.ACTIVE]),
                name="unique_open_loan_per_member_book",
            ),
        ]

    def __str__(self) -> str:
        return f"Loan #{self.pk} — {self.book.title} ({self.status})"

    @property
    def is_overdue(self) -> bool:
        return self.status == LoanStatus.ACTIVE and self.due_date is not None and self.due_date < timezone.localdate()

    @property
    def days_overdue(self) -> int:
        if not self.is_overdue or self.due_date is None:
            return 0
        return (timezone.localdate() - self.due_date).days


class FineReason(models.TextChoices):
    OVERDUE = "overdue", "Overdue return"


class FineStatus(models.TextChoices):
    UNPAID = "unpaid", "Unpaid"
    PAID = "paid", "Paid"
    WAIVED = "waived", "Waived"


class Fine(models.Model):
    loan = models.ForeignKey(Loan, on_delete=models.PROTECT, related_name="fines")
    member = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="fines")
    reason = models.CharField(max_length=20, choices=FineReason.choices, default=FineReason.OVERDUE)
    days_overdue = models.PositiveIntegerField()
    rate_per_day = models.DecimalField(max_digits=6, decimal_places=2)
    amount = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal("0.00"))
    status = models.CharField(max_length=20, choices=FineStatus.choices, default=FineStatus.UNPAID, db_index=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="resolved_fines",
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["member", "status"], name="idx_fine_member_status"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["loan", "reason"],
                condition=Q(reason=FineReason.OVERDUE),
                name="unique_overdue_fine_per_loan",
            ),
            models.CheckConstraint(condition=Q(amount__gte=0), name="fine_amount_non_negative"),
        ]

    def __str__(self) -> str:
        return f"Fine #{self.pk} — ${self.amount} ({self.status})"
