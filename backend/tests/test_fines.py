from datetime import timedelta
from decimal import Decimal

import pytest
from django.urls import reverse
from django.utils import timezone
from rest_framework import status

from apps.catalog.models import CopyCondition, CopyStatus
from apps.circulation.models import Fine, FineStatus, Loan, LoanStatus
from apps.settings_app.models import LibrarySettings
from tests.factories import BookCopyFactory, BookFactory, MemberFactory


@pytest.mark.django_db
class TestReturnsAndFines:
    def test_late_return_calculates_snapshot_fine_and_supports_pay_and_waive(
        self, member, member_client, librarian_client
    ):
        cfg = LibrarySettings.load()
        cfg.fine_per_day = Decimal("1.50")
        cfg.save()

        book = BookFactory()
        copy = BookCopyFactory(book=book, status=CopyStatus.BORROWED)
        loan = Loan.objects.create(
            book=book,
            copy=copy,
            member=member,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now() - timedelta(days=19),
            due_date=timezone.localdate() - timedelta(days=5),
        )

        ret_resp = librarian_client.post(
            reverse("v1:loan-return", args=[loan.id]),
            {"condition": CopyCondition.FAIR, "notes": "Minor crease on cover"},
            format="json",
        )
        assert ret_resp.status_code == status.HTTP_200_OK
        fine_data = ret_resp.data["fine"]
        assert fine_data is not None
        assert fine_data["days_overdue"] == 5
        assert Decimal(fine_data["rate_per_day"]) == Decimal("1.50")
        assert Decimal(fine_data["amount"]) == Decimal("7.50")
        assert fine_data["status"] == FineStatus.UNPAID

        # Updating LibrarySettings rate later must NOT mutate historical fine
        cfg.fine_per_day = Decimal("5.00")
        cfg.save()
        fine = Fine.objects.get(pk=fine_data["id"])
        assert fine.amount == Decimal("7.50")
        assert fine.rate_per_day == Decimal("1.50")

        # Member cannot mark fine paid or waived
        assert member_client.post(reverse("v1:fine-pay", args=[fine.id])).status_code == 403
        assert member_client.post(reverse("v1:fine-waive", args=[fine.id])).status_code == 403

        # Librarian marks fine as paid
        pay_resp = librarian_client.post(
            reverse("v1:fine-pay", args=[fine.id]),
            {"notes": "Cash received at desk"},
            format="json",
        )
        assert pay_resp.status_code == status.HTTP_200_OK
        assert pay_resp.data["status"] == FineStatus.PAID
        assert pay_resp.data["resolved_at"] is not None

        # Cannot waive or pay an already-paid fine
        assert librarian_client.post(reverse("v1:fine-waive", args=[fine.id])).status_code == 409
        assert librarian_client.post(reverse("v1:fine-pay", args=[fine.id])).status_code == 409

        # Waive flow on a second fine
        other = MemberFactory(email="waive@library.test")
        copy2 = BookCopyFactory(book=book, status=CopyStatus.BORROWED)
        loan2 = Loan.objects.create(
            book=book,
            copy=copy2,
            member=other,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now() - timedelta(days=16),
            due_date=timezone.localdate() - timedelta(days=2),
        )
        ret2 = librarian_client.post(reverse("v1:loan-return", args=[loan2.id]), {"condition": CopyCondition.GOOD}, format="json")
        fine2_id = ret2.data["fine"]["id"]
        waive_resp = librarian_client.post(
            reverse("v1:fine-waive", args=[fine2_id]),
            {"notes": "First-time courtesy"},
            format="json",
        )
        assert waive_resp.status_code == status.HTTP_200_OK
        assert waive_resp.data["status"] == FineStatus.WAIVED

        # Member isolation on fines
        assert member_client.get(reverse("v1:fine-detail", args=[fine2_id])).status_code == 404

    def test_damaged_and_lost_return_updates_copy_status(self, member, librarian_client):
        book = BookFactory()
        c_damaged = BookCopyFactory(book=book, status=CopyStatus.BORROWED)
        l_damaged = Loan.objects.create(
            book=book,
            copy=c_damaged,
            member=member,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now(),
            due_date=timezone.localdate() + timedelta(days=7),
        )
        librarian_client.post(
            reverse("v1:loan-return", args=[l_damaged.id]),
            {"condition": CopyCondition.DAMAGED},
            format="json",
        )
        c_damaged.refresh_from_db()
        assert c_damaged.status == CopyStatus.DAMAGED
        assert c_damaged.condition == CopyCondition.DAMAGED

        c_lost = BookCopyFactory(book=book, status=CopyStatus.BORROWED)
        l_lost = Loan.objects.create(
            book=book,
            copy=c_lost,
            member=member,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now(),
            due_date=timezone.localdate() + timedelta(days=7),
        )
        librarian_client.post(
            reverse("v1:loan-return", args=[l_lost.id]),
            {"condition": CopyCondition.POOR, "mark_lost": True},
            format="json",
        )
        c_lost.refresh_from_db()
        assert c_lost.status == CopyStatus.LOST

    def test_return_with_preexisting_unpaid_overdue_fine_updates_without_500(self, member, librarian_client):
        book = BookFactory()
        copy = BookCopyFactory(book=book, status=CopyStatus.BORROWED)
        loan = Loan.objects.create(
            book=book,
            copy=copy,
            member=member,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now() - timedelta(days=20),
            due_date=timezone.localdate() - timedelta(days=6),
        )
        Fine.objects.create(
            loan=loan,
            member=member,
            days_overdue=5,
            rate_per_day=Decimal("1.00"),
            amount=Decimal("5.00"),
            status=FineStatus.UNPAID,
            notes="Pre-seeded fine",
        )

        resp = librarian_client.post(
            reverse("v1:loan-return", args=[loan.id]),
            {"condition": CopyCondition.GOOD},
            format="json",
        )
        assert resp.status_code == status.HTTP_200_OK
        assert Fine.objects.filter(loan=loan).count() == 1
        assert resp.data["fine"]["days_overdue"] == 6
        assert Decimal(resp.data["fine"]["amount"]) == Decimal("6.00")
        copy.refresh_from_db()
        assert copy.status == CopyStatus.AVAILABLE
