import uuid

from django.db import models
from django.utils.text import slugify

from apps.catalog.validators import normalize_isbn, validate_isbn, validate_publication_year


def generate_copy_barcode() -> str:
    return f"CPY-{uuid.uuid4().hex[:8].upper()}"


class CopyCondition(models.TextChoices):
    NEW = "new", "New"
    GOOD = "good", "Good"
    FAIR = "fair", "Fair"
    POOR = "poor", "Poor"
    DAMAGED = "damaged", "Damaged"


class CopyStatus(models.TextChoices):
    AVAILABLE = "available", "Available"
    ON_HOLD = "on_hold", "On hold"
    BORROWED = "borrowed", "Borrowed"
    LOST = "lost", "Lost"
    DAMAGED = "damaged", "Damaged"


class AcquisitionSource(models.TextChoices):
    PURCHASE = "purchase", "Purchase"
    DONATION = "donation", "Donation"


class Category(models.Model):
    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(max_length=120, unique=True)
    description = models.TextField(blank=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "categories"

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs) -> None:
        if not self.slug:
            self.slug = slugify(self.name)
        super().save(*args, **kwargs)


class Author(models.Model):
    name = models.CharField(max_length=150, db_index=True)
    bio = models.TextField(blank=True)

    class Meta:
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class Book(models.Model):
    title = models.CharField(max_length=255, db_index=True)
    isbn = models.CharField(
        max_length=17,
        unique=True,
        null=True,
        blank=True,
        validators=[validate_isbn],
        help_text="Normalized ISBN-10 or ISBN-13 (optional for unlabelled donated works).",
    )
    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="books",
    )
    authors = models.ManyToManyField(Author, related_name="books", blank=True)
    publisher = models.CharField(max_length=150, blank=True)
    publication_year = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[validate_publication_year],
    )
    description = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["title", "id"]
        indexes = [
            models.Index(fields=["category", "title"], name="idx_book_category_title"),
        ]

    def __str__(self) -> str:
        return self.title

    def save(self, *args, **kwargs) -> None:
        if self.isbn:
            self.isbn = normalize_isbn(self.isbn)
        elif self.isbn == "":
            self.isbn = None
        super().save(*args, **kwargs)


class BookCopy(models.Model):
    book = models.ForeignKey(
        Book,
        on_delete=models.PROTECT,
        related_name="copies",
    )
    barcode = models.CharField(max_length=64, unique=True, db_index=True)
    condition = models.CharField(
        max_length=20,
        choices=CopyCondition.choices,
        default=CopyCondition.GOOD,
    )
    status = models.CharField(
        max_length=20,
        choices=CopyStatus.choices,
        default=CopyStatus.AVAILABLE,
    )
    acquisition_source = models.CharField(
        max_length=20,
        choices=AcquisitionSource.choices,
        default=AcquisitionSource.PURCHASE,
    )
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["barcode"]
        verbose_name_plural = "book copies"
        indexes = [
            models.Index(fields=["book", "status"], name="idx_copy_book_status"),
        ]

    def __str__(self) -> str:
        return f"{self.barcode} ({self.book.title})"
