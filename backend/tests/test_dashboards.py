from datetime import timedelta
from decimal import Decimal

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework import status

from apps.catalog.models import CopyCondition, CopyStatus
from apps.circulation.models import Fine, FineStatus, Loan, LoanStatus
from apps.donations.models import BookDonation, DonationStatus
from apps.reservations.models import Reservation, ReservationStatus
from tests.factories import BookCopyFactory, BookFactory, MemberFactory


@pytest.mark.django_db
class TestDashboards:
    def test_dashboard_role_guards(self, api_client, member_client, librarian_client):
        assert api_client.get(reverse("v1:dashboard-member")).status_code == 401
        assert api_client.get(reverse("v1:dashboard-librarian")).status_code == 401
        assert member_client.get(reverse("v1:dashboard-librarian")).status_code == 403
        assert librarian_client.get(reverse("v1:dashboard-member")).status_code == 403

    def test_member_and_librarian_dashboards_return_accurate_scoped_data(
        self, member, member_client, librarian_client
    ):
        other = MemberFactory(email="dash-other@library.test")
        b1 = BookFactory(title="Overdue Book")
        c1 = BookCopyFactory(book=b1, status=CopyStatus.BORROWED)
        overdue_loan = Loan.objects.create(
            book=b1,
            copy=c1,
            member=member,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now() - timedelta(days=20),
            due_date=timezone.localdate() - timedelta(days=6),
        )
        Fine.objects.create(
            loan=overdue_loan,
            member=member,
            days_overdue=6,
            rate_per_day=Decimal("1.00"),
            amount=Decimal("6.00"),
            status=FineStatus.UNPAID,
        )

        # Other member's pending request and donation (must NOT leak into member dashboard!)
        b2 = BookFactory(title="Other Member Book")
        Loan.objects.create(book=b2, member=other, status=LoanStatus.REQUESTED)
        BookDonation.objects.create(
            donor=other,
            title="Other Donation",
            authors_text="Jane Doe",
            condition=CopyCondition.GOOD,
            status=DonationStatus.PENDING,
        )

        b3 = BookFactory(title="Held Book")
        c3 = BookCopyFactory(book=b3, status=CopyStatus.ON_HOLD)
        Reservation.objects.create(
            book=b3,
            member=member,
            copy=c3,
            status=ReservationStatus.READY,
            ready_at=timezone.now(),
            hold_expires_at=timezone.now() + timedelta(hours=24),
        )
        BookDonation.objects.create(
            donor=member,
            title="My Approved Donation",
            authors_text="John Doe",
            condition=CopyCondition.GOOD,
            status=DonationStatus.APPROVED,
        )

        # Member dashboard check (isolated!)
        m_resp = member_client.get(reverse("v1:dashboard-member"))
        assert m_resp.status_code == status.HTTP_200_OK
        assert len(m_resp.data["active_loans"]) == 1
        assert m_resp.data["active_loans"][0]["book_title"] == "Overdue Book"
        assert len(m_resp.data["unpaid_fines"]) == 1
        assert len(m_resp.data["reservations"]) == 1
        assert m_resp.data["donations_summary"]["approved"] == 1
        assert m_resp.data["donations_summary"]["pending"] == 0

        # Librarian dashboard check (sees aggregate across all members!)
        l_resp = librarian_client.get(reverse("v1:dashboard-librarian"))
        assert l_resp.status_code == status.HTTP_200_OK
        counts = l_resp.data["counts"]
        assert counts["pending_loan_requests"] == 1
        assert counts["overdue_loans"] == 1
        assert counts["pending_donations"] == 1
        assert counts["approved_donations"] == 1
        assert counts["ready_holds"] == 1
        assert Decimal(counts["unpaid_fines_total"]) == Decimal("6.00")
        assert len(l_resp.data["pending_loan_requests"]) == 1
        assert len(l_resp.data["overdue_loans"]) == 1
        assert len(l_resp.data["pending_donations"]) == 1
        assert len(l_resp.data["approved_donations"]) == 1
        assert len(l_resp.data["expiring_holds"]) == 1
