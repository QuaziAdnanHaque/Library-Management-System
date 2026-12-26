from django.db.models import Count, IntegerField, OuterRef, QuerySet, Subquery, Value
from django.db.models.functions import Coalesce

from apps.catalog.models import Book, BookCopy, CopyStatus


def _copy_count_subquery(status: str | None = None) -> Subquery:
    qs = BookCopy.objects.filter(book_id=OuterRef("pk"))
    if status is not None:
        qs = qs.filter(status=status)
    return Subquery(
        qs.order_by().values("book_id").annotate(c=Count("id")).values("c")[:1],
        output_field=IntegerField(),
    )


def _waiting_reservations_subquery() -> Subquery:
    from apps.reservations.models import Reservation, ReservationStatus

    return Subquery(
        Reservation.objects.filter(
            book_id=OuterRef("pk"),
            status=ReservationStatus.WAITING,
        )
        .order_by()
        .values("book_id")
        .annotate(c=Count("id"))
        .values("c")[:1],
        output_field=IntegerField(),
    )


def get_books_queryset() -> QuerySet[Book]:
    """Return books annotated with exact copy counts and prefetched relations (no N+1)."""
    return (
        Book.objects.select_related("category")
        .prefetch_related("authors")
        .annotate(
            total_copies=Coalesce(_copy_count_subquery(), Value(0)),
            available_copies=Coalesce(_copy_count_subquery(CopyStatus.AVAILABLE), Value(0)),
            on_hold_copies=Coalesce(_copy_count_subquery(CopyStatus.ON_HOLD), Value(0)),
            borrowed_copies=Coalesce(_copy_count_subquery(CopyStatus.BORROWED), Value(0)),
            waiting_count=Coalesce(_waiting_reservations_subquery(), Value(0)),
        )
    )
