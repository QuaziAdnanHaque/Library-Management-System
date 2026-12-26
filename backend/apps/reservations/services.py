from datetime import timedelta

from django.db import IntegrityError, transaction
from django.db.models import Case, Count, IntegerField, OuterRef, Q, QuerySet, Subquery, Value, When
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.accounts.models import User, UserRole
from apps.catalog.models import Book, BookCopy, CopyStatus
from apps.circulation.models import Loan, LoanStatus
from apps.core.exceptions import ConflictError, DomainError, InvalidStateTransitionError
from apps.reservations.models import Reservation, ReservationStatus
from apps.settings_app.models import LibrarySettings


def get_reservations_queryset() -> QuerySet[Reservation]:
    """Return reservations annotated with exact 1-indexed FIFO queue position (no N+1)."""
    ahead_count = Coalesce(
        Subquery(
            Reservation.objects.filter(
                book_id=OuterRef("book_id"),
                status=ReservationStatus.WAITING,
            )
            .filter(
                Q(created_at__lt=OuterRef("created_at"))
                | (Q(created_at=OuterRef("created_at")) & Q(id__lt=OuterRef("id")))
            )
            .order_by()
            .values("book_id")
            .annotate(c=Count("id"))
            .values("c")[:1],
            output_field=IntegerField(),
        ),
        Value(0),
        output_field=IntegerField(),
    )
    return Reservation.objects.select_related("book", "book__category", "copy", "member").annotate(
        queue_position=Case(
            When(status=ReservationStatus.WAITING, then=Value(1) + ahead_count),
            default=Value(None),
            output_field=IntegerField(),
        )
    )


@transaction.atomic
def create_reservation(*, member: User, book: Book) -> Reservation:
    if member.role != UserRole.MEMBER:
        raise DomainError("Only library members can reserve books.", code="member_required", status_code=403)

    from apps.circulation.services import _assert_no_overdue_or_excess_fines

    # Lock order: User -> Book
    locked_member = User.objects.select_for_update().get(pk=member.pk)
    locked_book = Book.objects.select_for_update().get(pk=book.pk)
    config = LibrarySettings.load()

    if Reservation.objects.filter(
        member=locked_member,
        book=locked_book,
        status__in=[ReservationStatus.WAITING, ReservationStatus.READY],
    ).exists():
        raise ConflictError(
            "You already have an active reservation for this book.",
            code="duplicate_reservation",
        )

    if Loan.objects.filter(
        member=locked_member,
        book=locked_book,
        status__in=[LoanStatus.REQUESTED, LoanStatus.ACTIVE],
    ).exists():
        raise ConflictError(
            "You already have a pending request or active loan for this book.",
            code="already_borrowed_or_requested",
        )

    _assert_no_overdue_or_excess_fines(locked_member, config)

    if BookCopy.objects.filter(book=locked_book, status=CopyStatus.AVAILABLE).exists():
        raise ConflictError(
            "A copy is currently available. Please request to borrow it directly instead of reserving.",
            code="copy_available_borrow_instead",
        )

    try:
        return Reservation.objects.create(
            book=locked_book,
            member=locked_member,
            status=ReservationStatus.WAITING,
        )
    except IntegrityError as exc:
        raise ConflictError(
            "You already have an active reservation for this book.",
            code="duplicate_reservation",
        ) from exc


@transaction.atomic
def assign_available_copy(copy: BookCopy) -> Reservation | None:
    """Assign a newly available copy to the oldest waiting reservation, or mark it available.

    Lock order: Book -> BookCopy -> Reservation.
    """
    Book.objects.select_for_update().get(pk=copy.book_id)
    locked_copy = BookCopy.objects.select_for_update().get(pk=copy.pk)

    next_res = (
        Reservation.objects.select_for_update()
        .filter(book_id=locked_copy.book_id, status=ReservationStatus.WAITING)
        .order_by("created_at", "id")
        .first()
    )

    if next_res is None:
        locked_copy.status = CopyStatus.AVAILABLE
        locked_copy.save(update_fields=["status", "updated_at"])
        return None

    config = LibrarySettings.load()
    now = timezone.now()
    next_res.status = ReservationStatus.READY
    next_res.copy = locked_copy
    next_res.ready_at = now
    next_res.hold_expires_at = now + timedelta(hours=config.reservation_hold_hours)
    next_res.save(update_fields=["status", "copy", "ready_at", "hold_expires_at"])

    locked_copy.status = CopyStatus.ON_HOLD
    locked_copy.save(update_fields=["status", "updated_at"])
    return next_res


@transaction.atomic
def cancel_reservation(*, reservation_id: int, actor: User) -> Reservation:
    peek = Reservation.objects.filter(pk=reservation_id).first()
    if peek is None:
        raise DomainError("Reservation not found.", code="not_found", status_code=404)
    if actor.role == UserRole.MEMBER and peek.member_id != actor.id:
        raise DomainError("You can only cancel your own reservations.", code="permission_denied", status_code=403)

    # Consistent lock order: User -> Book -> BookCopy -> Reservation
    User.objects.select_for_update().get(pk=peek.member_id)
    Book.objects.select_for_update().get(pk=peek.book_id)
    locked_copy = BookCopy.objects.select_for_update().get(pk=peek.copy_id) if peek.copy_id else None
    locked_res = Reservation.objects.select_for_update().get(pk=reservation_id)

    if locked_res.status not in (ReservationStatus.WAITING, ReservationStatus.READY):
        raise InvalidStateTransitionError(
            f"Only waiting or ready reservations can be cancelled (current status: {locked_res.status})."
        )

    was_ready = locked_res.status == ReservationStatus.READY
    locked_res.status = ReservationStatus.CANCELLED
    locked_res.cancelled_at = timezone.now()
    locked_res.save(update_fields=["status", "cancelled_at"])

    if was_ready and locked_copy is not None:
        assign_available_copy(locked_copy)

    return locked_res


def expire_ready_reservations() -> dict[str, int]:
    """Expire holds past hold_expires_at and pass each copy to the next member or available."""
    now = timezone.now()
    candidate_ids = list(
        Reservation.objects.filter(
            status=ReservationStatus.READY,
            hold_expires_at__lte=now,
        )
        .order_by("hold_expires_at", "id")
        .values_list("id", flat=True)
    )

    stats = {"expired": 0, "reassigned": 0, "released": 0}
    for res_id in candidate_ids:
        with transaction.atomic():
            peek = Reservation.objects.filter(pk=res_id).first()
            if peek is None:
                continue
            Book.objects.select_for_update().get(pk=peek.book_id)
            locked_copy = BookCopy.objects.select_for_update().get(pk=peek.copy_id) if peek.copy_id else None
            locked_res = Reservation.objects.select_for_update().get(pk=res_id)

            if (
                locked_res.status != ReservationStatus.READY
                or locked_res.hold_expires_at is None
                or locked_res.hold_expires_at > timezone.now()
            ):
                continue

            locked_res.status = ReservationStatus.EXPIRED
            locked_res.save(update_fields=["status"])
            stats["expired"] += 1

            if locked_copy is not None:
                promoted = assign_available_copy(locked_copy)
                if promoted is not None:
                    stats["reassigned"] += 1
                else:
                    stats["released"] += 1

    return stats
