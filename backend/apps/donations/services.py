import uuid

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User, UserRole
from apps.catalog import services as catalog_services
from apps.catalog.models import AcquisitionSource, Book, Category, CopyCondition, CopyStatus
from apps.catalog.validators import normalize_isbn, validate_isbn
from apps.core.exceptions import DomainError, InvalidStateTransitionError
from apps.donations.models import BookDonation, DonationStatus


def _parse_author_names(authors_text: str) -> list[str]:
    names = [part.strip() for part in authors_text.split(",") if part.strip()]
    return names


@transaction.atomic
def submit_donation(
    *,
    donor: User,
    title: str,
    authors_text: str,
    condition: str,
    isbn: str | None = None,
    category: Category | None = None,
    publisher: str = "",
    publication_year: int | None = None,
    donor_notes: str = "",
) -> BookDonation:
    if donor.role != UserRole.MEMBER:
        raise DomainError("Only library members can submit donations.", code="member_required", status_code=403)

    if not _parse_author_names(authors_text):
        raise DomainError(
            "Provide at least one author name.",
            code="author_required",
            status_code=400,
            details={"authors_text": ["Provide at least one author name."]},
        )

    normalized_isbn: str | None = None
    if isbn and isbn.strip():
        normalized_isbn = normalize_isbn(isbn)
        validate_isbn(normalized_isbn)

    return BookDonation.objects.create(
        donor=donor,
        title=title.strip(),
        authors_text=authors_text.strip(),
        isbn=normalized_isbn,
        category=category,
        publisher=publisher.strip(),
        publication_year=publication_year,
        condition=condition,
        donor_notes=donor_notes.strip(),
        status=DonationStatus.PENDING,
    )


@transaction.atomic
def approve_donation(*, donation_id: int, librarian: User, review_notes: str = "") -> BookDonation:
    donation = BookDonation.objects.select_for_update().filter(pk=donation_id).first()
    if donation is None:
        raise DomainError("Donation not found.", code="not_found", status_code=404)
    if donation.status != DonationStatus.PENDING:
        raise InvalidStateTransitionError(
            f"Only pending donations can be approved (current status: {donation.status})."
        )
    donation.status = DonationStatus.APPROVED
    donation.reviewed_by = librarian
    donation.reviewed_at = timezone.now()
    donation.review_notes = review_notes.strip()
    donation.save(update_fields=["status", "reviewed_by", "reviewed_at", "review_notes", "updated_at"])
    return donation


@transaction.atomic
def reject_donation(*, donation_id: int, librarian: User, review_notes: str = "") -> BookDonation:
    donation = BookDonation.objects.select_for_update().filter(pk=donation_id).first()
    if donation is None:
        raise DomainError("Donation not found.", code="not_found", status_code=404)
    if donation.status != DonationStatus.PENDING:
        raise InvalidStateTransitionError(
            f"Only pending donations can be rejected (current status: {donation.status})."
        )
    donation.status = DonationStatus.REJECTED
    donation.reviewed_by = librarian
    donation.reviewed_at = timezone.now()
    donation.review_notes = review_notes.strip()
    donation.save(update_fields=["status", "reviewed_by", "reviewed_at", "review_notes", "updated_at"])
    return donation


@transaction.atomic
def receive_donation(
    *,
    donation_id: int,
    librarian: User,
    barcode: str = "",
    isbn: str | None = None,
    category: Category | None = None,
    condition: str | None = None,
    review_notes: str = "",
) -> BookDonation:
    """Mark an approved donation as received, creating Book (if new) and BookCopy."""
    donation = (
        BookDonation.objects.select_for_update(of=("self",))
        .select_related("donor", "category")
        .filter(pk=donation_id)
        .first()
    )
    if donation is None:
        raise DomainError("Donation not found.", code="not_found", status_code=404)
    if donation.status != DonationStatus.APPROVED:
        raise InvalidStateTransitionError(
            f"Only approved donations can be marked received (current status: {donation.status})."
        )

    final_isbn: str | None = donation.isbn
    if isbn is not None:
        cleaned_isbn = isbn.strip()
        if cleaned_isbn:
            normalized = normalize_isbn(cleaned_isbn)
            validate_isbn(normalized)
            final_isbn = normalized
        else:
            final_isbn = None

    final_category = category or donation.category
    final_condition = condition or donation.condition

    book: Book | None = None
    if final_isbn:
        book = Book.objects.filter(isbn=final_isbn).first()

    if book is None:
        if final_category is None:
            raise DomainError(
                "A category must be selected before receiving a donation for a new book.",
                code="category_required",
                status_code=400,
                details={"category_id": ["Select a category for this new book."]},
            )
        author_names = _parse_author_names(donation.authors_text)
        book = catalog_services.create_book(
            title=donation.title,
            category=final_category,
            isbn=final_isbn,
            author_names=author_names,
            publisher=donation.publisher,
            publication_year=donation.publication_year,
            description=donation.donor_notes,
        )

    final_barcode = barcode.strip().upper() or f"DON-{uuid.uuid4().hex[:8].upper()}"
    initial_status = CopyStatus.DAMAGED if final_condition == CopyCondition.DAMAGED else CopyStatus.AVAILABLE
    copy = catalog_services.create_copy(
        book=book,
        barcode=final_barcode,
        condition=final_condition,
        status=initial_status,
        acquisition_source=AcquisitionSource.DONATION,
        notes=f"Donated by {donation.donor.get_full_name()}",
    )

    donation.status = DonationStatus.RECEIVED
    donation.isbn = final_isbn
    donation.category = final_category or book.category
    donation.condition = final_condition
    if review_notes.strip():
        donation.review_notes = review_notes.strip()
    donation.received_by = librarian
    donation.received_at = timezone.now()
    donation.resolved_book = book
    donation.created_copy = copy
    donation.save()
    return donation
