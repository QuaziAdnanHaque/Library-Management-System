from datetime import timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils import timezone

from apps.accounts.models import User, UserRole
from apps.catalog.models import Book, BookCopy, CopyCondition, CopyStatus
from apps.circulation.models import Fine, FineReason, FineStatus, Loan, LoanStatus
from apps.core.exceptions import ConflictError, DomainError, InvalidStateTransitionError
from apps.settings_app.models import LibrarySettings


def _get_unpaid_fines_total(member: User) -> Decimal:
    total = Fine.objects.filter(member=member, status=FineStatus.UNPAID).aggregate(total=Sum("amount"))["total"]
    return total if total is not None else Decimal("0.00")


def _has_overdue_loans(member: User) -> bool:
    return Loan.objects.filter(
        member=member,
        status=LoanStatus.ACTIVE,
        due_date__lt=timezone.localdate(),
    ).exists()


def get_member_borrowing_status(member: User) -> dict:
    config = LibrarySettings.load()
    active_count = Loan.objects.filter(member=member, status=LoanStatus.ACTIVE).count()
    requested_count = Loan.objects.filter(member=member, status=LoanStatus.REQUESTED).count()
    overdue_count = Loan.objects.filter(
        member=member,
        status=LoanStatus.ACTIVE,
        due_date__lt=timezone.localdate(),
    ).count()
    unpaid_total = _get_unpaid_fines_total(member)
    fines_blocked = unpaid_total > config.fine_block_limit
    overdue_blocked = overdue_count > 0
    limit_reached = (active_count + requested_count) >= config.max_active_loans
    return {
        "active_loans_count": active_count,
        "requested_loans_count": requested_count,
        "max_active_loans": config.max_active_loans,
        "overdue_loans_count": overdue_count,
        "unpaid_fines_total": unpaid_total,
        "fine_block_limit": config.fine_block_limit,
        "is_blocked_overdue": overdue_blocked,
        "is_blocked_fines": fines_blocked,
        "is_limit_reached": limit_reached,
        "can_request_more": not (overdue_blocked or fines_blocked or limit_reached),
    }


def _assert_no_overdue_or_excess_fines(member: User, config: LibrarySettings) -> None:
    if _has_overdue_loans(member):
        raise DomainError(
            "Borrowing is blocked because you have overdue books. Please return them first.",
            code="member_has_overdue_loans",
            status_code=400,
        )
    unpaid_total = _get_unpaid_fines_total(member)
    if unpaid_total > config.fine_block_limit:
        raise DomainError(
            f"Borrowing is blocked because unpaid fines (${unpaid_total:.2f}) exceed the ${config.fine_block_limit:.2f} limit.",
            code="unpaid_fines_limit_exceeded",
            status_code=400,
            details={
                "unpaid_fines_total": str(unpaid_total),
                "fine_block_limit": str(config.fine_block_limit),
            },
        )


def _assert_loan_limit(
    member: User,
    config: LibrarySettings,
    *,
    include_requested: bool,
    exclude_loan_id: int | None = None,
) -> None:
    statuses = [LoanStatus.ACTIVE, LoanStatus.REQUESTED] if include_requested else [LoanStatus.ACTIVE]
    qs = Loan.objects.filter(member=member, status__in=statuses)
    if exclude_loan_id is not None:
        qs = qs.exclude(pk=exclude_loan_id)
    count = qs.count()
    if count >= config.max_active_loans:
        label = "active and pending" if include_requested else "active"
        raise DomainError(
            f"You have reached the maximum of {config.max_active_loans} {label} loans.",
            code="loan_limit_exceeded",
            status_code=400,
        )


def _book_has_waiting_reservation(book: Book) -> bool:
    from apps.reservations.models import Reservation, ReservationStatus

    return Reservation.objects.filter(book=book, status=ReservationStatus.WAITING).exists()


def _assign_available_copy(copy: BookCopy) -> None:
    from apps.reservations.services import assign_available_copy

    assign_available_copy(copy)


def _get_ready_reservation_for_copy_and_member(copy: BookCopy, member: User):
    from apps.reservations.models import Reservation, ReservationStatus

    return (
        Reservation.objects.select_for_update()
        .filter(
            copy=copy,
            member=member,
            status=ReservationStatus.READY,
            hold_expires_at__gt=timezone.now(),
        )
        .first()
    )


def _member_has_ready_reservation(book: Book, member: User) -> bool:
    from apps.reservations.models import Reservation, ReservationStatus

    return Reservation.objects.filter(
        book=book,
        member=member,
        status=ReservationStatus.READY,
        hold_expires_at__gt=timezone.now(),
    ).exists()


@transaction.atomic
def request_loan(*, member: User, book: Book) -> Loan:
    """Create a pending loan request for a book. Enforces all member eligibility checks."""
    if member.role != UserRole.MEMBER:
        raise DomainError("Only library members can request loans.", code="member_required", status_code=403)

    # Consistent lock order: User -> Book
    locked_member = User.objects.select_for_update().get(pk=member.pk)
    locked_book = Book.objects.select_for_update().get(pk=book.pk)
    config = LibrarySettings.load()

    if Loan.objects.filter(
        member=locked_member,
        book=locked_book,
        status__in=[LoanStatus.REQUESTED, LoanStatus.ACTIVE],
    ).exists():
        raise ConflictError(
            "You already have a pending request or active loan for this book.",
            code="duplicate_loan_request",
        )

    _assert_no_overdue_or_excess_fines(locked_member, config)
    _assert_loan_limit(locked_member, config, include_requested=True)

    has_available = BookCopy.objects.filter(book=locked_book, status=CopyStatus.AVAILABLE).exists()
    has_own_hold = _member_has_ready_reservation(locked_book, locked_member)
    if not has_available and not has_own_hold:
        raise ConflictError(
            "No copies are currently available for borrowing. Please join the reservation queue instead.",
            code="no_copy_available",
        )

    try:
        return Loan.objects.create(book=locked_book, member=locked_member, status=LoanStatus.REQUESTED)
    except IntegrityError as exc:
        raise ConflictError(
            "You already have a pending request or active loan for this book.",
            code="duplicate_loan_request",
        ) from exc


@transaction.atomic
def issue_loan(
    *,
    loan_id: int,
    librarian: User,
    copy_id: int | None = None,
    barcode: str | None = None,
) -> Loan:
    """Issue a specific physical copy for a pending loan request with row-level locking."""
    if copy_id is None and not (barcode and barcode.strip()):
        raise DomainError(
            "Provide either copy_id or barcode to issue a copy.",
            code="copy_identifier_required",
            status_code=400,
        )

    peek = Loan.objects.select_related("book", "member").filter(pk=loan_id).first()
    if peek is None:
        raise DomainError("Loan request not found.", code="not_found", status_code=404)

    # Consistent lock order: User -> Book -> BookCopy -> Loan
    locked_member = User.objects.select_for_update().get(pk=peek.member_id)
    locked_book = Book.objects.select_for_update().get(pk=peek.book_id)

    copy_qs = BookCopy.objects.select_for_update()
    if copy_id is not None:
        locked_copy = copy_qs.filter(pk=copy_id).first()
    else:
        locked_copy = copy_qs.filter(barcode__iexact=barcode.strip()).first()

    if locked_copy is None:
        raise DomainError("Book copy not found.", code="copy_not_found", status_code=404)

    locked_loan = Loan.objects.select_for_update().get(pk=loan_id)
    if locked_loan.status != LoanStatus.REQUESTED:
        raise InvalidStateTransitionError(
            f"Only requested loans can be issued (current status: {locked_loan.status})."
        )

    if locked_copy.book_id != locked_book.id:
        raise DomainError(
            "The selected copy does not belong to the requested book.",
            code="copy_book_mismatch",
            status_code=400,
        )

    ready_reservation = None
    if locked_copy.status == CopyStatus.ON_HOLD:
        ready_reservation = _get_ready_reservation_for_copy_and_member(locked_copy, locked_member)
        if ready_reservation is None:
            raise ConflictError(
                "This copy is currently on hold for another member.",
                code="copy_on_hold",
            )
    elif locked_copy.status != CopyStatus.AVAILABLE:
        raise ConflictError(
            f"This copy cannot be issued because its status is '{locked_copy.status}'.",
            code="copy_unavailable",
        )

    config = LibrarySettings.load()
    _assert_no_overdue_or_excess_fines(locked_member, config)
    _assert_loan_limit(locked_member, config, include_requested=False, exclude_loan_id=locked_loan.id)

    now = timezone.now()
    locked_copy.status = CopyStatus.BORROWED
    locked_copy.save(update_fields=["status", "updated_at"])

    locked_loan.copy = locked_copy
    locked_loan.status = LoanStatus.ACTIVE
    locked_loan.issued_by = librarian
    locked_loan.issued_at = now
    locked_loan.due_date = timezone.localdate() + timedelta(days=config.loan_days)

    try:
        locked_loan.save()
    except IntegrityError as exc:
        raise ConflictError(
            "This copy is already actively issued on another loan.",
            code="copy_already_issued",
        ) from exc

    if ready_reservation is not None:
        ready_reservation.status = "fulfilled"
        ready_reservation.fulfilled_at = now
        ready_reservation.save(update_fields=["status", "fulfilled_at"])

    return locked_loan


@transaction.atomic
def reject_loan(*, loan_id: int, librarian: User, reason: str = "") -> Loan:
    locked_loan = Loan.objects.select_for_update().filter(pk=loan_id).first()
    if locked_loan is None:
        raise DomainError("Loan request not found.", code="not_found", status_code=404)
    if locked_loan.status != LoanStatus.REQUESTED:
        raise InvalidStateTransitionError(
            f"Only requested loans can be rejected (current status: {locked_loan.status})."
        )
    locked_loan.status = LoanStatus.REJECTED
    locked_loan.rejection_reason = reason.strip()
    locked_loan.save(update_fields=["status", "rejection_reason"])
    return locked_loan


@transaction.atomic
def cancel_loan(*, loan_id: int, actor: User) -> Loan:
    locked_loan = Loan.objects.select_for_update().filter(pk=loan_id).first()
    if locked_loan is None:
        raise DomainError("Loan request not found.", code="not_found", status_code=404)
    if actor.role == UserRole.MEMBER and locked_loan.member_id != actor.id:
        raise DomainError("You can only cancel your own loan requests.", code="permission_denied", status_code=403)
    if locked_loan.status != LoanStatus.REQUESTED:
        raise InvalidStateTransitionError(
            f"Only requested loans can be cancelled (current status: {locked_loan.status})."
        )
    locked_loan.status = LoanStatus.CANCELLED
    locked_loan.save(update_fields=["status"])
    return locked_loan


@transaction.atomic
def renew_loan(*, loan_id: int, actor: User) -> Loan:
    peek = Loan.objects.filter(pk=loan_id).first()
    if peek is None:
        raise DomainError("Loan not found.", code="not_found", status_code=404)
    if actor.role == UserRole.MEMBER and peek.member_id != actor.id:
        raise DomainError("You can only renew your own loans.", code="permission_denied", status_code=403)

    locked_member = User.objects.select_for_update().get(pk=peek.member_id)
    locked_book = Book.objects.select_for_update().get(pk=peek.book_id)
    locked_loan = Loan.objects.select_for_update().get(pk=loan_id)

    if locked_loan.status != LoanStatus.ACTIVE or locked_loan.due_date is None:
        raise InvalidStateTransitionError("Only active loans can be renewed.")

    config = LibrarySettings.load()
    if locked_loan.renewal_count >= config.max_renewals:
        raise DomainError(
            f"This loan has already reached the maximum of {config.max_renewals} renewal(s).",
            code="renewal_limit_reached",
            status_code=400,
        )

    if locked_loan.due_date < timezone.localdate():
        raise DomainError(
            "Overdue loans cannot be renewed. Please return the book.",
            code="loan_overdue_cannot_renew",
            status_code=400,
        )

    _assert_no_overdue_or_excess_fines(locked_member, config)

    if _book_has_waiting_reservation(locked_book):
        raise ConflictError(
            "This book cannot be renewed because another member is waiting in the reservation queue.",
            code="reservation_waiting",
        )

    locked_loan.due_date = locked_loan.due_date + timedelta(days=config.loan_days)
    locked_loan.renewal_count += 1
    locked_loan.renewed_at = timezone.now()
    locked_loan.save(update_fields=["due_date", "renewal_count", "renewed_at"])
    return locked_loan


@transaction.atomic
def request_early_return(*, loan_id: int, actor: User, note: str = "") -> Loan:
    """Record a member's intent to return an active non-overdue book early at the desk."""
    locked_loan = Loan.objects.select_for_update().filter(pk=loan_id).first()
    if locked_loan is None:
        raise DomainError("Loan not found.", code="not_found", status_code=404)
    if actor.role != UserRole.MEMBER or locked_loan.member_id != actor.id:
        raise DomainError("You can only request early return for your own loans.", code="permission_denied", status_code=403)
    if locked_loan.status != LoanStatus.ACTIVE or locked_loan.due_date is None:
        raise InvalidStateTransitionError("Only active loans can be requested for early return.")
    if locked_loan.due_date < timezone.localdate():
        raise DomainError(
            "This loan is already overdue. Please return the book at the desk.",
            code="loan_already_overdue",
            status_code=400,
        )
    if locked_loan.early_return_requested_at is not None:
        raise ConflictError(
            "You have already requested an early return for this loan.",
            code="early_return_already_requested",
        )

    locked_loan.early_return_requested_at = timezone.now()
    locked_loan.early_return_note = note.strip()
    locked_loan.save(update_fields=["early_return_requested_at", "early_return_note"])
    return locked_loan


@transaction.atomic
def cancel_early_return(*, loan_id: int, actor: User) -> Loan:
    locked_loan = Loan.objects.select_for_update().filter(pk=loan_id).first()
    if locked_loan is None:
        raise DomainError("Loan not found.", code="not_found", status_code=404)
    if actor.role != UserRole.MEMBER or locked_loan.member_id != actor.id:
        raise DomainError("You can only cancel your own early return request.", code="permission_denied", status_code=403)
    if locked_loan.status != LoanStatus.ACTIVE or locked_loan.early_return_requested_at is None:
        raise InvalidStateTransitionError("No active early return request to cancel.")

    locked_loan.early_return_requested_at = None
    locked_loan.early_return_note = ""
    locked_loan.save(update_fields=["early_return_requested_at", "early_return_note"])
    return locked_loan


@transaction.atomic
def return_loan(
    *,
    loan_id: int,
    librarian: User,
    condition: str,
    mark_lost: bool = False,
    notes: str = "",
) -> tuple[Loan, Fine | None]:
    peek = Loan.objects.filter(pk=loan_id).first()
    if peek is None:
        raise DomainError("Loan not found.", code="not_found", status_code=404)

    # Consistent lock order: User -> Book -> BookCopy -> Loan
    User.objects.select_for_update().get(pk=peek.member_id)
    Book.objects.select_for_update().get(pk=peek.book_id)
    locked_copy = BookCopy.objects.select_for_update().get(pk=peek.copy_id) if peek.copy_id else None
    locked_loan = Loan.objects.select_for_update().get(pk=loan_id)

    if locked_loan.status != LoanStatus.ACTIVE or locked_copy is None or locked_loan.due_date is None:
        raise InvalidStateTransitionError(
            f"Only active loans can be returned (current status: {locked_loan.status})."
        )

    config = LibrarySettings.load()
    now = timezone.now()
    today = timezone.localdate()
    days_late = max(0, (today - locked_loan.due_date).days)

    fine: Fine | None = None
    if days_late > 0 and config.fine_per_day > Decimal("0.00"):
        amount = (Decimal(days_late) * config.fine_per_day).quantize(Decimal("0.01"))
        existing_fine = (
            Fine.objects.select_for_update()
            .filter(loan=locked_loan, reason=FineReason.OVERDUE)
            .first()
        )
        if existing_fine is None:
            fine = Fine.objects.create(
                loan=locked_loan,
                member_id=locked_loan.member_id,
                reason=FineReason.OVERDUE,
                days_overdue=days_late,
                rate_per_day=config.fine_per_day,
                amount=amount,
                status=FineStatus.UNPAID,
            )
        elif existing_fine.status == FineStatus.UNPAID:
            existing_fine.days_overdue = days_late
            existing_fine.rate_per_day = config.fine_per_day
            existing_fine.amount = amount
            existing_fine.save(update_fields=["days_overdue", "rate_per_day", "amount"])
            fine = existing_fine
        else:
            fine = existing_fine

    locked_copy.condition = condition
    if mark_lost:
        locked_copy.status = CopyStatus.LOST
        locked_copy.save(update_fields=["condition", "status", "updated_at"])
    elif condition == CopyCondition.DAMAGED:
        locked_copy.status = CopyStatus.DAMAGED
        locked_copy.save(update_fields=["condition", "status", "updated_at"])
    else:
        locked_copy.save(update_fields=["condition", "updated_at"])
        _assign_available_copy(locked_copy)

    locked_loan.status = LoanStatus.RETURNED
    locked_loan.returned_at = now
    locked_loan.received_by = librarian
    locked_loan.return_condition = condition
    if notes.strip():
        locked_loan.notes = f"{locked_loan.notes}\n{notes.strip()}".strip()
    locked_loan.save()

    return locked_loan, fine


@transaction.atomic
def resolve_fine(*, fine_id: int, librarian: User, target_status: str, notes: str = "") -> Fine:
    if target_status not in (FineStatus.PAID, FineStatus.WAIVED):
        raise DomainError("Invalid target fine status.", code="invalid_fine_status", status_code=400)

    locked_fine = Fine.objects.select_for_update().filter(pk=fine_id).first()
    if locked_fine is None:
        raise DomainError("Fine not found.", code="not_found", status_code=404)
    if locked_fine.status != FineStatus.UNPAID:
        raise InvalidStateTransitionError(
            f"Only unpaid fines can be marked {target_status} (current status: {locked_fine.status})."
        )

    locked_fine.status = target_status
    locked_fine.resolved_by = librarian
    locked_fine.resolved_at = timezone.now()
    if notes.strip():
        locked_fine.notes = f"{locked_fine.notes}\n{notes.strip()}".strip()
    locked_fine.save()
    return locked_fine
