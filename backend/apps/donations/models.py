from django.conf import settings
from django.db import models

from apps.catalog.models import Book, BookCopy, Category, CopyCondition
from apps.catalog.validators import normalize_isbn, validate_isbn, validate_publication_year


class DonationStatus(models.TextChoices):
    PENDING = "pending", "Pending review"
    APPROVED = "approved", "Approved"
    REJECTED = "rejected", "Rejected"
    RECEIVED = "received", "Received"


class BookDonation(models.Model):
    donor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="donations")
    title = models.CharField(max_length=255)
    authors_text = models.CharField(
        max_length=500,
        help_text="Comma-separated author names provided by the donor.",
    )
    isbn = models.CharField(max_length=17, null=True, blank=True, validators=[validate_isbn])
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="donations",
    )
    publisher = models.CharField(max_length=150, blank=True)
    publication_year = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[validate_publication_year],
    )
    condition = models.CharField(max_length=20, choices=CopyCondition.choices, default=CopyCondition.GOOD)
    donor_notes = models.TextField(blank=True)

    status = models.CharField(
        max_length=20,
        choices=DonationStatus.choices,
        default=DonationStatus.PENDING,
        db_index=True,
    )
    review_notes = models.TextField(blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="reviewed_donations",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    received_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="received_donations",
    )
    received_at = models.DateTimeField(null=True, blank=True)
    resolved_book = models.ForeignKey(
        Book,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="donations",
    )
    created_copy = models.ForeignKey(
        BookCopy,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="source_donations",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["status", "created_at"], name="idx_donation_status_created"),
            models.Index(fields=["donor", "status"], name="idx_donation_donor_status"),
        ]

    def __str__(self) -> str:
        return f"Donation #{self.pk} — {self.title} ({self.status})"

    def save(self, *args, **kwargs) -> None:
        if self.isbn:
            self.isbn = normalize_isbn(self.isbn)
        elif self.isbn == "":
            self.isbn = None
        super().save(*args, **kwargs)
