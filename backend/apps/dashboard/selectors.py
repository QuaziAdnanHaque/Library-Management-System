from decimal import Decimal

from django.db.models import Count, Sum
from django.utils import timezone

from apps.accounts.models import User
from apps.catalog.models import BookCopy, CopyStatus
from apps.circulation.models import Fine, FineStatus, Loan, LoanStatus
from apps.circulation.serializers import BorrowingStatusSerializer, FineSerializer, LoanSerializer
from apps.circulation.services import get_member_borrowing_status
from apps.donations.models import BookDonation, DonationStatus
from apps.donations.serializers import BookDonationSerializer
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.serializers import ReservationSerializer
from apps.reservations.services import get_reservations_queryset


def _loan_qs():
    return Loan.objects.select_related(
        "book",
        "book__category",
        "copy",
        "member",
        "issued_by",
        "received_by",
    ).prefetch_related("book__authors", "fines")


def _donation_qs():
    return BookDonation.objects.select_related(
        "donor",
        "category",
        "reviewed_by",
        "received_by",
        "resolved_book",
        "created_copy",
    )


def get_member_dashboard(member: User) -> dict:
    borrowing_status = BorrowingStatusSerializer(get_member_borrowing_status(member)).data

    active_loans = (
        _loan_qs()
        .filter(member=member, status__in=[LoanStatus.ACTIVE, LoanStatus.REQUESTED])
        .order_by("due_date", "requested_at")[:10]
    )
    reservations = (
        get_reservations_queryset()
        .filter(member=member, status__in=[ReservationStatus.READY, ReservationStatus.WAITING])
        .order_by("status", "created_at", "id")[:10]
    )
    unpaid_fines = Fine.objects.select_related("loan", "loan__book", "loan__copy", "member", "resolved_by").filter(
        member=member, status=FineStatus.UNPAID
    )[:5]

    donation_counts = {status: 0 for status, _ in DonationStatus.choices}
    for row in (
        BookDonation.objects.filter(donor=member)
        .values("status")
        .annotate(c=Count("id"))
    ):
        donation_counts[row["status"]] = row["c"]

    recent_donations = _donation_qs().filter(donor=member).order_by("-created_at", "-id")[:5]

    return {
        "borrowing_status": borrowing_status,
        "active_loans": LoanSerializer(active_loans, many=True).data,
        "reservations": ReservationSerializer(reservations, many=True).data,
        "unpaid_fines": FineSerializer(unpaid_fines, many=True).data,
        "donations_summary": donation_counts,
        "recent_donations": BookDonationSerializer(recent_donations, many=True).data,
    }


def get_librarian_dashboard() -> dict:
    today = timezone.localdate()

    copy_counts = {status: 0 for status, _ in CopyStatus.choices}
    for row in BookCopy.objects.values("status").annotate(c=Count("id")):
        copy_counts[row["status"]] = row["c"]

    unpaid_agg = Fine.objects.filter(status=FineStatus.UNPAID).aggregate(
        count=Count("id"),
        total=Sum("amount"),
    )

    counts = {
        "pending_loan_requests": Loan.objects.filter(status=LoanStatus.REQUESTED).count(),
        "active_loans": Loan.objects.filter(status=LoanStatus.ACTIVE).count(),
        "overdue_loans": Loan.objects.filter(status=LoanStatus.ACTIVE, due_date__lt=today).count(),
        "early_return_requests": Loan.objects.filter(
            status=LoanStatus.ACTIVE,
            early_return_requested_at__isnull=False,
        ).count(),
        "pending_donations": BookDonation.objects.filter(status=DonationStatus.PENDING).count(),
        "approved_donations": BookDonation.objects.filter(status=DonationStatus.APPROVED).count(),
        "ready_holds": Reservation.objects.filter(status=ReservationStatus.READY).count(),
        "waiting_reservations": Reservation.objects.filter(status=ReservationStatus.WAITING).count(),
        "unpaid_fines_count": unpaid_agg["count"] or 0,
        "unpaid_fines_total": str(unpaid_agg["total"] if unpaid_agg["total"] is not None else Decimal("0.00")),
        "available_copies": copy_counts[CopyStatus.AVAILABLE],
        "on_hold_copies": copy_counts[CopyStatus.ON_HOLD],
        "damaged_or_lost_copies": copy_counts[CopyStatus.DAMAGED] + copy_counts[CopyStatus.LOST],
    }

    pending_requests = _loan_qs().filter(status=LoanStatus.REQUESTED).order_by("requested_at", "id")[:8]
    overdue_loans = _loan_qs().filter(status=LoanStatus.ACTIVE, due_date__lt=today).order_by("due_date", "id")[:8]
    pending_donations = _donation_qs().filter(status=DonationStatus.PENDING).order_by("created_at", "id")[:8]
    approved_donations = _donation_qs().filter(status=DonationStatus.APPROVED).order_by("reviewed_at", "id")[:8]
    expiring_holds = (
        get_reservations_queryset()
        .filter(status=ReservationStatus.READY)
        .order_by("hold_expires_at", "id")[:8]
    )

    return {
        "counts": counts,
        "pending_loan_requests": LoanSerializer(pending_requests, many=True).data,
        "overdue_loans": LoanSerializer(overdue_loans, many=True).data,
        "pending_donations": BookDonationSerializer(pending_donations, many=True).data,
        "approved_donations": BookDonationSerializer(approved_donations, many=True).data,
        "expiring_holds": ReservationSerializer(expiring_holds, many=True).data,
    }
