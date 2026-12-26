from collections.abc import Iterable

from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.utils.text import slugify

from apps.catalog.models import (
    AcquisitionSource,
    Author,
    Book,
    BookCopy,
    Category,
    CopyCondition,
    CopyStatus,
    generate_copy_barcode,
)
from apps.catalog.validators import normalize_isbn, validate_isbn
from apps.core.exceptions import ConflictError, DomainError


@transaction.atomic
def create_category(*, name: str, description: str = "", slug: str | None = None) -> Category:
    cleaned_name = name.strip()
    target_slug = (slug or slugify(cleaned_name)).strip()
    if not target_slug:
        raise DomainError("Category name must produce a valid slug.", code="invalid_slug", status_code=400)
    try:
        return Category.objects.create(name=cleaned_name, slug=target_slug, description=description.strip())
    except IntegrityError as exc:
        raise ConflictError(
            "A category with this name or slug already exists.",
            code="category_already_exists",
        ) from exc


@transaction.atomic
def update_category(category: Category, *, name: str | None = None, description: str | None = None, slug: str | None = None) -> Category:
    if name is not None:
        category.name = name.strip()
    if slug is not None:
        category.slug = slugify(slug.strip())
    if description is not None:
        category.description = description.strip()
    try:
        category.save()
    except IntegrityError as exc:
        raise ConflictError(
            "A category with this name or slug already exists.",
            code="category_already_exists",
        ) from exc
    return category


def delete_category(category: Category) -> None:
    try:
        category.delete()
    except ProtectedError as exc:
        raise ConflictError(
            "Cannot delete a category that still has books assigned.",
            code="category_in_use",
        ) from exc


@transaction.atomic
def create_author(*, name: str, bio: str = "") -> Author:
    return Author.objects.create(name=name.strip(), bio=bio.strip())


@transaction.atomic
def update_author(author: Author, *, name: str | None = None, bio: str | None = None) -> Author:
    if name is not None:
        author.name = name.strip()
    if bio is not None:
        author.bio = bio.strip()
    author.save()
    return author


def delete_author(author: Author) -> None:
    if author.books.exists():
        raise ConflictError(
            "Cannot delete an author who is linked to books in the catalog.",
            code="author_in_use",
        )
    author.delete()


def resolve_authors(
    *,
    author_ids: Iterable[int] | None = None,
    author_names: Iterable[str] | None = None,
) -> list[Author]:
    """Resolve existing Author IDs and get-or-create authors supplied by name."""
    resolved: dict[int, Author] = {}
    if author_ids:
        id_list = list(author_ids)
        found = list(Author.objects.filter(id__in=id_list))
        found_ids = {a.id for a in found}
        missing = [aid for aid in id_list if aid not in found_ids]
        if missing:
            raise DomainError(
                f"Author ID(s) not found: {', '.join(map(str, missing))}.",
                code="author_not_found",
                status_code=400,
                details={"author_ids": [f"Unknown author ID(s): {missing}"]},
            )
        for author in found:
            resolved[author.id] = author

    if author_names:
        for raw_name in author_names:
            cleaned = raw_name.strip()
            if not cleaned:
                continue
            existing = Author.objects.filter(name__iexact=cleaned).first()
            if existing is None:
                existing = Author.objects.create(name=cleaned)
            resolved[existing.id] = existing

    return list(resolved.values())


@transaction.atomic
def create_book(
    *,
    title: str,
    category: Category,
    isbn: str | None = None,
    author_ids: Iterable[int] | None = None,
    author_names: Iterable[str] | None = None,
    publisher: str = "",
    publication_year: int | None = None,
    description: str = "",
) -> Book:
    normalized_isbn: str | None = None
    if isbn and isbn.strip():
        normalized_isbn = normalize_isbn(isbn)
        validate_isbn(normalized_isbn)
        if Book.objects.filter(isbn=normalized_isbn).exists():
            raise ConflictError(
                "A book with this ISBN already exists.",
                code="isbn_already_exists",
                details={"isbn": ["A book with this ISBN already exists."]},
            )

    authors = resolve_authors(author_ids=author_ids, author_names=author_names)
    if not authors:
        raise DomainError(
            "At least one author is required.",
            code="author_required",
            status_code=400,
            details={"authors": ["Provide at least one author ID or name."]},
        )

    book = Book.objects.create(
        title=title.strip(),
        isbn=normalized_isbn,
        category=category,
        publisher=publisher.strip(),
        publication_year=publication_year,
        description=description.strip(),
    )
    book.authors.set(authors)
    return book


@transaction.atomic
def update_book(
    book: Book,
    *,
    title: str | None = None,
    category: Category | None = None,
    isbn: str | None = ...,  # type: ignore[assignment]
    author_ids: Iterable[int] | None = None,
    author_names: Iterable[str] | None = None,
    publisher: str | None = None,
    publication_year: int | None = ...,  # type: ignore[assignment]
    description: str | None = None,
) -> Book:
    if title is not None:
        book.title = title.strip()
    if category is not None:
        book.category = category
    if isbn is not ...:
        if isbn and isbn.strip():
            normalized = normalize_isbn(isbn)
            validate_isbn(normalized)
            if Book.objects.exclude(pk=book.pk).filter(isbn=normalized).exists():
                raise ConflictError(
                    "Another book with this ISBN already exists.",
                    code="isbn_already_exists",
                    details={"isbn": ["Another book with this ISBN already exists."]},
                )
            book.isbn = normalized
        else:
            book.isbn = None
    if publisher is not None:
        book.publisher = publisher.strip()
    if publication_year is not ...:
        book.publication_year = publication_year
    if description is not None:
        book.description = description.strip()

    book.save()

    if author_ids is not None or author_names is not None:
        authors = resolve_authors(author_ids=author_ids, author_names=author_names)
        if not authors:
            raise DomainError(
                "At least one author is required.",
                code="author_required",
                status_code=400,
                details={"authors": ["Provide at least one author ID or name."]},
            )
        book.authors.set(authors)

    return book


def delete_book(book: Book) -> None:
    try:
        book.delete()
    except ProtectedError as exc:
        raise ConflictError(
            "Cannot delete a book that has physical copies or circulation history.",
            code="book_has_copies",
        ) from exc


@transaction.atomic
def create_copy(
    *,
    book: Book,
    barcode: str | None = None,
    condition: str = CopyCondition.GOOD,
    status: str = CopyStatus.AVAILABLE,
    acquisition_source: str = AcquisitionSource.PURCHASE,
    notes: str = "",
) -> BookCopy:
    if status in (CopyStatus.BORROWED, CopyStatus.ON_HOLD):
        raise DomainError(
            "New copies cannot be created directly as borrowed or on_hold.",
            code="invalid_initial_status",
            status_code=400,
        )

    final_barcode = (barcode or "").strip().upper() or generate_copy_barcode()
    if condition == CopyCondition.DAMAGED and status == CopyStatus.AVAILABLE:
        status = CopyStatus.DAMAGED

    try:
        copy = BookCopy.objects.create(
            book=book,
            barcode=final_barcode,
            condition=condition,
            status=status,
            acquisition_source=acquisition_source,
            notes=notes.strip(),
        )
    except IntegrityError as exc:
        raise ConflictError(
            "A copy with this barcode already exists.",
            code="barcode_already_exists",
            details={"barcode": ["A copy with this barcode already exists."]},
        ) from exc

    if copy.status == CopyStatus.AVAILABLE:
        from apps.reservations.services import assign_available_copy

        assign_available_copy(copy)
        copy.refresh_from_db()

    return copy


@transaction.atomic
def update_copy(
    copy: BookCopy,
    *,
    condition: str | None = None,
    status: str | None = None,
    notes: str | None = None,
) -> BookCopy:
    # Lock Book before BookCopy to match global lock order
    Book.objects.select_for_update().get(pk=copy.book_id)
    locked = BookCopy.objects.select_for_update().get(pk=copy.pk)
    became_available = False

    if status is not None and status != locked.status:
        if locked.status in (CopyStatus.BORROWED, CopyStatus.ON_HOLD):
            raise ConflictError(
                f"Cannot manually change status while copy is {locked.status}. Process return or reservation first.",
                code="copy_status_managed_by_workflow",
            )
        if status in (CopyStatus.BORROWED, CopyStatus.ON_HOLD):
            raise DomainError(
                f"Status '{status}' can only be set through circulation or reservation workflows.",
                code="invalid_manual_status",
                status_code=400,
            )
        became_available = status == CopyStatus.AVAILABLE and locked.status != CopyStatus.AVAILABLE
        locked.status = status

    if condition is not None:
        locked.condition = condition
        if condition == CopyCondition.DAMAGED and locked.status == CopyStatus.AVAILABLE:
            locked.status = CopyStatus.DAMAGED
            became_available = False

    if notes is not None:
        locked.notes = notes.strip()

    locked.save()
    if became_available:
        from apps.reservations.services import assign_available_copy

        assign_available_copy(locked)
        locked.refresh_from_db()
    return locked


@transaction.atomic
def delete_copy(copy: BookCopy) -> None:
    locked = BookCopy.objects.select_for_update().get(pk=copy.pk)
    if locked.status in (CopyStatus.BORROWED, CopyStatus.ON_HOLD):
        raise ConflictError(
            f"Cannot delete a copy that is currently {locked.status}.",
            code="copy_in_use",
        )
    try:
        locked.delete()
    except ProtectedError as exc:
        raise ConflictError(
            "Cannot delete a copy with historical loan or reservation records.",
            code="copy_has_history",
        ) from exc
