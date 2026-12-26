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
class TestBorrowingWorkflow:
    def test_request_issue_renew_return_full_lifecycle(self, member, member_client, librarian_client):
        book = BookFactory()
        copy = BookCopyFactory(book=book, barcode="LIFE-001", condition=CopyCondition.NEW)

        # Member requests the book (not a specific copy)
        req_resp = member_client.post(reverse("v1:loan-list"), {"book_id": book.id}, format="json")
        assert req_resp.status_code == status.HTTP_201_CREATED
        assert req_resp.data["status"] == LoanStatus.REQUESTED
        assert req_resp.data["copy"] is None
        loan_id = req_resp.data["id"]

        # Duplicate request for same book is rejected
        dup_resp = member_client.post(reverse("v1:loan-list"), {"book_id": book.id}, format="json")
        assert dup_resp.status_code == status.HTTP_409_CONFLICT
        assert dup_resp.data["error"]["code"] == "duplicate_loan_request"

        # Librarian issues specific copy
        issue_resp = librarian_client.post(
            reverse("v1:loan-issue", args=[loan_id]),
            {"copy_id": copy.id},
            format="json",
        )
        assert issue_resp.status_code == status.HTTP_200_OK
        assert issue_resp.data["status"] == LoanStatus.ACTIVE
        assert issue_resp.data["copy_barcode"] == "LIFE-001"
        expected_due = timezone.localdate() + timedelta(days=14)
        assert issue_resp.data["due_date"] == expected_due.isoformat()

        copy.refresh_from_db()
        assert copy.status == CopyStatus.BORROWED

        # Member renews once (adds 14 days)
        renew_resp = member_client.post(reverse("v1:loan-renew", args=[loan_id]))
        assert renew_resp.status_code == status.HTTP_200_OK
        assert renew_resp.data["renewal_count"] == 1
        assert renew_resp.data["due_date"] == (expected_due + timedelta(days=14)).isoformat()

        # Second renewal is blocked
        renew2 = member_client.post(reverse("v1:loan-renew", args=[loan_id]))
        assert renew2.status_code == status.HTTP_400_BAD_REQUEST
        assert renew2.data["error"]["code"] == "renewal_limit_reached"

        # Librarian processes on-time return
        ret_resp = librarian_client.post(
            reverse("v1:loan-return", args=[loan_id]),
            {"condition": CopyCondition.GOOD},
            format="json",
        )
        assert ret_resp.status_code == status.HTTP_200_OK
        assert ret_resp.data["loan"]["status"] == LoanStatus.RETURNED
        assert ret_resp.data["fine"] is None

        copy.refresh_from_db()
        assert copy.status == CopyStatus.AVAILABLE
        assert copy.condition == CopyCondition.GOOD

    def test_loan_limit_blocks_fourth_loan(self, member_client):
        for _ in range(3):
            book = BookFactory()
            BookCopyFactory(book=book)
            resp = member_client.post(reverse("v1:loan-list"), {"book_id": book.id}, format="json")
            assert resp.status_code == status.HTTP_201_CREATED

        fourth = BookFactory()
        BookCopyFactory(book=fourth)
        blocked = member_client.post(reverse("v1:loan-list"), {"book_id": fourth.id}, format="json")
        assert blocked.status_code == status.HTTP_400_BAD_REQUEST
        assert blocked.data["error"]["code"] == "loan_limit_exceeded"

    def test_overdue_loan_blocks_new_borrowing_and_renewal(self, member, member_client):
        overdue_book = BookFactory()
        overdue_copy = BookCopyFactory(book=overdue_book)
        overdue_loan = Loan.objects.create(
            book=overdue_book,
            copy=overdue_copy,
            member=member,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now() - timedelta(days=20),
            due_date=timezone.localdate() - timedelta(days=6),
        )
        overdue_copy.status = CopyStatus.BORROWED
        overdue_copy.save()

        new_book = BookFactory()
        BookCopyFactory(book=new_book)
        blocked_req = member_client.post(reverse("v1:loan-list"), {"book_id": new_book.id}, format="json")
        assert blocked_req.status_code == status.HTTP_400_BAD_REQUEST
        assert blocked_req.data["error"]["code"] == "member_has_overdue_loans"

        blocked_renew = member_client.post(reverse("v1:loan-renew", args=[overdue_loan.id]))
        assert blocked_renew.status_code == status.HTTP_400_BAD_REQUEST
        assert blocked_renew.data["error"]["code"] == "loan_overdue_cannot_renew"

    def test_unpaid_fines_strictly_above_limit_blocks_borrowing(self, member, member_client):
        cfg = LibrarySettings.load()
        cfg.fine_block_limit = Decimal("10.00")
        cfg.save()

        past_book = BookFactory()
        past_copy = BookCopyFactory(book=past_book)
        past_loan = Loan.objects.create(
            book=past_book,
            copy=past_copy,
            member=member,
            status=LoanStatus.RETURNED,
            issued_at=timezone.now() - timedelta(days=25),
            due_date=timezone.localdate() - timedelta(days=11),
            returned_at=timezone.now(),
        )
        fine = Fine.objects.create(
            loan=past_loan,
            member=member,
            days_overdue=10,
            rate_per_day=Decimal("1.00"),
            amount=Decimal("10.00"),
            status=FineStatus.UNPAID,
        )

        # Exactly at limit ($10.00 == $10.00) is still ALLOWED
        b1 = BookFactory()
        BookCopyFactory(book=b1)
        ok_resp = member_client.post(reverse("v1:loan-list"), {"book_id": b1.id}, format="json")
        assert ok_resp.status_code == status.HTTP_201_CREATED

        # Going above limit ($11.00 > $10.00) BLOCKS borrowing
        fine.amount = Decimal("11.00")
        fine.save()

        b2 = BookFactory()
        BookCopyFactory(book=b2)
        blocked = member_client.post(reverse("v1:loan-list"), {"book_id": b2.id}, format="json")
        assert blocked.status_code == status.HTTP_400_BAD_REQUEST
        assert blocked.data["error"]["code"] == "unpaid_fines_limit_exceeded"

    def test_borrow_permissions_and_member_isolation(self, member, member_client, librarian_client):
        other = MemberFactory(email="other@library.test")
        book = BookFactory()
        copy = BookCopyFactory(book=book)
        other_loan = Loan.objects.create(book=book, member=other, status=LoanStatus.REQUESTED)

        # Librarian cannot request a loan as a member
        assert librarian_client.post(reverse("v1:loan-list"), {"book_id": book.id}, format="json").status_code == 403

        # Member cannot see, cancel, or issue another member's loan
        assert member_client.get(reverse("v1:loan-detail", args=[other_loan.id])).status_code == 404
        assert member_client.post(reverse("v1:loan-cancel", args=[other_loan.id])).status_code == 404
        assert member_client.post(reverse("v1:loan-issue", args=[other_loan.id]), {"copy_id": copy.id}, format="json").status_code == 403

        # Member list only returns own loans
        list_resp = member_client.get(reverse("v1:loan-list"))
        assert list_resp.data["count"] == 0

    def test_cancel_and_reject_loan_request(self, member, member_client, librarian_client):
        book = BookFactory()
        BookCopyFactory(book=book)

        r1 = member_client.post(reverse("v1:loan-list"), {"book_id": book.id}, format="json")
        cancel = member_client.post(reverse("v1:loan-cancel", args=[r1.data["id"]]))
        assert cancel.status_code == status.HTTP_200_OK
        assert cancel.data["status"] == LoanStatus.CANCELLED

        r2 = member_client.post(reverse("v1:loan-list"), {"book_id": book.id}, format="json")
        reject = librarian_client.post(
            reverse("v1:loan-reject", args=[r2.data["id"]]),
            {"reason": "Copy reserved for event."},
            format="json",
        )
        assert reject.status_code == status.HTTP_200_OK
        assert reject.data["status"] == LoanStatus.REJECTED
        assert reject.data["rejection_reason"] == "Copy reserved for event."

    def test_early_return_request_cancel_and_librarian_completion(self, member, member_client, librarian_client):
        other = MemberFactory(email="early-other@library.test")
        book = BookFactory()
        copy = BookCopyFactory(book=book, status=CopyStatus.BORROWED)
        loan = Loan.objects.create(
            book=book,
            copy=copy,
            member=member,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now() - timedelta(days=2),
            due_date=timezone.localdate() + timedelta(days=12),
        )

        # Member requests early return with optional note
        req_resp = member_client.post(
            reverse("v1:loan-request-early-return", args=[loan.id]),
            {"note": "Dropping off tomorrow morning."},
            format="json",
        )
        assert req_resp.status_code == status.HTTP_200_OK
        assert req_resp.data["early_return_requested_at"] is not None
        assert req_resp.data["early_return_note"] == "Dropping off tomorrow morning."

        # Duplicate request blocked
        dup = member_client.post(reverse("v1:loan-request-early-return", args=[loan.id]), {}, format="json")
        assert dup.status_code == status.HTTP_409_CONFLICT
        assert dup.data["error"]["code"] == "early_return_already_requested"

        # Librarian sees it in filter and dashboard counts
        filtered = librarian_client.get(reverse("v1:loan-list"), {"early_return_requested": "true"})
        assert filtered.data["count"] == 1
        assert filtered.data["results"][0]["id"] == loan.id
        dash = librarian_client.get(reverse("v1:dashboard-librarian"))
        assert dash.data["counts"]["early_return_requests"] == 1

        # Cancel and re-request works
        cancel_resp = member_client.post(reverse("v1:loan-cancel-early-return", args=[loan.id]))
        assert cancel_resp.status_code == status.HTTP_200_OK
        assert cancel_resp.data["early_return_requested_at"] is None

        # Librarian cannot call member early return endpoint; other member gets 404
        assert librarian_client.post(reverse("v1:loan-request-early-return", args=[loan.id]), {}, format="json").status_code == 403
        from rest_framework.test import APIClient
        from rest_framework_simplejwt.tokens import RefreshToken

        other_client = APIClient()
        other_client.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(other).access_token}")
        assert other_client.post(reverse("v1:loan-request-early-return", args=[loan.id]), {}, format="json").status_code == 404

        # Overdue loan cannot request early return
        overdue_book = BookFactory()
        overdue_copy = BookCopyFactory(book=overdue_book, status=CopyStatus.BORROWED)
        overdue_loan = Loan.objects.create(
            book=overdue_book,
            copy=overdue_copy,
            member=member,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now() - timedelta(days=20),
            due_date=timezone.localdate() - timedelta(days=3),
        )
        bad_overdue = member_client.post(reverse("v1:loan-request-early-return", args=[overdue_loan.id]), {}, format="json")
        assert bad_overdue.status_code == status.HTTP_400_BAD_REQUEST
        assert bad_overdue.data["error"]["code"] == "loan_already_overdue"

        # Librarian completes early return with $0 fine
        member_client.post(reverse("v1:loan-request-early-return", args=[loan.id]), {"note": "Here now"}, format="json")
        ret = librarian_client.post(
            reverse("v1:loan-return", args=[loan.id]),
            {"condition": CopyCondition.GOOD},
            format="json",
        )
        assert ret.status_code == status.HTTP_200_OK
        assert ret.data["fine"] is None
        copy.refresh_from_db()
        assert copy.status == CopyStatus.AVAILABLE
        assert librarian_client.get(reverse("v1:loan-list"), {"early_return_requested": "true"}).data["count"] == 0
