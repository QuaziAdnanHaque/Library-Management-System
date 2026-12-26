from datetime import timedelta
from io import StringIO

import pytest
from django.core.management import call_command
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework.test import APIClient

from apps.catalog.models import CopyCondition, CopyStatus
from apps.circulation.models import Loan, LoanStatus
from apps.reservations.models import Reservation, ReservationStatus
from tests.factories import BookCopyFactory, BookFactory, MemberFactory


def _client_for(user) -> APIClient:
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {RefreshToken.for_user(user).access_token}")
    return client


@pytest.mark.django_db
class TestReservationsQueue:
    def test_cannot_reserve_when_copy_is_available(self, member_client):
        book = BookFactory()
        BookCopyFactory(book=book, status=CopyStatus.AVAILABLE)

        resp = member_client.post(reverse("v1:reservation-list"), {"book_id": book.id}, format="json")
        assert resp.status_code == status.HTTP_409_CONFLICT
        assert resp.data["error"]["code"] == "copy_available_borrow_instead"

    def test_fifo_queue_return_hold_expiry_and_release(self, librarian_client):
        m1 = MemberFactory(email="q1@library.test")
        m2 = MemberFactory(email="q2@library.test")
        m3 = MemberFactory(email="q3@library.test")
        c1, c2, c3 = _client_for(m1), _client_for(m2), _client_for(m3)

        book = BookFactory()
        copy = BookCopyFactory(book=book, barcode="RES-001", status=CopyStatus.BORROWED)
        borrower = MemberFactory(email="borrower@library.test")
        loan = Loan.objects.create(
            book=book,
            copy=copy,
            member=borrower,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now() - timedelta(days=5),
            due_date=timezone.localdate() + timedelta(days=9),
        )

        # Renewal is allowed before anyone waits
        r1 = c1.post(reverse("v1:reservation-list"), {"book_id": book.id}, format="json")
        r2 = c2.post(reverse("v1:reservation-list"), {"book_id": book.id}, format="json")
        r3 = c3.post(reverse("v1:reservation-list"), {"book_id": book.id}, format="json")

        assert r1.status_code == 201 and r1.data["queue_position"] == 1
        assert r2.status_code == 201 and r2.data["queue_position"] == 2
        assert r3.status_code == 201 and r3.data["queue_position"] == 3

        # Duplicate reservation blocked
        dup = c1.post(reverse("v1:reservation-list"), {"book_id": book.id}, format="json")
        assert dup.status_code == 409

        # Member isolation: m2 cannot see or cancel m1's reservation
        assert c2.get(reverse("v1:reservation-detail", args=[r1.data["id"]])).status_code == 404
        assert c2.post(reverse("v1:reservation-cancel", args=[r1.data["id"]])).status_code == 404

        # Renewal of active loan is blocked because members are waiting
        blocked_renew = _client_for(borrower).post(reverse("v1:loan-renew", args=[loan.id]))
        assert blocked_renew.status_code == 409
        assert blocked_renew.data["error"]["code"] == "reservation_waiting"

        # Returning copy in good condition holds it for m1 for 48 hours
        ret = librarian_client.post(
            reverse("v1:loan-return", args=[loan.id]),
            {"condition": CopyCondition.GOOD},
            format="json",
        )
        assert ret.status_code == 200
        copy.refresh_from_db()
        assert copy.status == CopyStatus.ON_HOLD

        res1 = Reservation.objects.get(pk=r1.data["id"])
        assert res1.status == ReservationStatus.READY
        assert res1.copy_id == copy.id
        hours_diff = (res1.hold_expires_at - res1.ready_at).total_seconds() / 3600
        assert 47.9 <= hours_diff <= 48.1

        # m2 is now queue_position 1 among waiting reservations
        m2_view = c2.get(reverse("v1:reservation-detail", args=[r2.data["id"]]))
        assert m2_view.data["queue_position"] == 1

        # Expire m1's hold -> automatically passes to m2 for 48 hours
        Reservation.objects.filter(pk=res1.id).update(hold_expires_at=timezone.now() - timedelta(minutes=1))
        out = StringIO()
        call_command("expire_reservations", stdout=out)
        assert "Expired 1 hold(s): reassigned 1, released 0" in out.getvalue()

        res1.refresh_from_db()
        res2 = Reservation.objects.get(pk=r2.data["id"])
        assert res1.status == ReservationStatus.EXPIRED
        assert res2.status == ReservationStatus.READY
        assert res2.copy_id == copy.id

        # Running expire_reservations again immediately is idempotent
        out_noop = StringIO()
        call_command("expire_reservations", stdout=out_noop)
        assert "Expired 0 hold(s)" in out_noop.getvalue()

        # m2 cancels their ready hold -> immediately passes to m3
        cancel_resp = c2.post(reverse("v1:reservation-cancel", args=[res2.id]))
        assert cancel_resp.status_code == 200
        assert cancel_resp.data["status"] == ReservationStatus.CANCELLED

        res3 = Reservation.objects.get(pk=r3.data["id"])
        assert res3.status == ReservationStatus.READY
        assert res3.copy_id == copy.id

        # Expire m3's hold with nobody left -> copy returns to AVAILABLE
        Reservation.objects.filter(pk=res3.id).update(hold_expires_at=timezone.now() - timedelta(minutes=1))
        out2 = StringIO()
        call_command("expire_reservations", stdout=out2)
        assert "Expired 1 hold(s): reassigned 0, released 1" in out2.getvalue()

        copy.refresh_from_db()
        assert copy.status == CopyStatus.AVAILABLE

    def test_ready_reservation_allows_borrow_and_blocks_others(self, librarian_client):
        holder = MemberFactory(email="holder@library.test")
        other = MemberFactory(email="other-res@library.test")
        holder_client = _client_for(holder)
        other_client = _client_for(other)

        book = BookFactory()
        copy = BookCopyFactory(book=book, barcode="HOLD-001", status=CopyStatus.ON_HOLD)
        res = Reservation.objects.create(
            book=book,
            member=holder,
            copy=copy,
            status=ReservationStatus.READY,
            ready_at=timezone.now(),
            hold_expires_at=timezone.now() + timedelta(hours=48),
        )

        # Holder can request the book even though available_copies == 0
        holder_req = holder_client.post(reverse("v1:loan-list"), {"book_id": book.id}, format="json")
        assert holder_req.status_code == 201

        # Other member cannot request or be issued the held copy
        other_req = other_client.post(reverse("v1:loan-list"), {"book_id": book.id}, format="json")
        assert other_req.status_code == 409
        other_loan = Loan.objects.create(book=book, member=other, status=LoanStatus.REQUESTED)
        bad_issue = librarian_client.post(
            reverse("v1:loan-issue", args=[other_loan.id]),
            {"copy_id": copy.id},
            format="json",
        )
        assert bad_issue.status_code == 409
        assert bad_issue.data["error"]["code"] == "copy_on_hold"

        # Librarian issues the held copy to the holder -> reservation becomes fulfilled
        ok_issue = librarian_client.post(
            reverse("v1:loan-issue", args=[holder_req.data["id"]]),
            {"copy_id": copy.id},
            format="json",
        )
        assert ok_issue.status_code == 200
        res.refresh_from_db()
        assert res.status == ReservationStatus.FULFILLED
        assert res.fulfilled_at is not None

    def test_damaged_return_does_not_hold_copy_and_new_copy_auto_promotes(self, librarian_client):
        borrower = MemberFactory(email="dmg-b@library.test")
        waiter = MemberFactory(email="dmg-w@library.test")
        book = BookFactory()
        copy = BookCopyFactory(book=book, status=CopyStatus.BORROWED)
        loan = Loan.objects.create(
            book=book,
            copy=copy,
            member=borrower,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now(),
            due_date=timezone.localdate() + timedelta(days=7),
        )
        res = Reservation.objects.create(book=book, member=waiter, status=ReservationStatus.WAITING)

        librarian_client.post(
            reverse("v1:loan-return", args=[loan.id]),
            {"condition": CopyCondition.DAMAGED},
            format="json",
        )
        copy.refresh_from_db()
        res.refresh_from_db()
        assert copy.status == CopyStatus.DAMAGED
        assert res.status == ReservationStatus.WAITING

        # Repairing copy to available automatically promotes the waiter
        librarian_client.patch(
            reverse("v1:copy-detail", args=[copy.id]),
            {"condition": CopyCondition.FAIR, "status": CopyStatus.AVAILABLE},
            format="json",
        )
        copy.refresh_from_db()
        res.refresh_from_db()
        assert copy.status == CopyStatus.ON_HOLD
        assert res.status == ReservationStatus.READY
        assert res.copy_id == copy.id

    def test_renewal_allowed_when_only_ready_hold_exists_with_own_copy(self):
        b1 = MemberFactory(email="ren-b1@library.test")
        b2 = MemberFactory(email="ren-b2@library.test")
        book = BookFactory()
        c_loaned = BookCopyFactory(book=book, status=CopyStatus.BORROWED)
        c_held = BookCopyFactory(book=book, status=CopyStatus.ON_HOLD)
        loan = Loan.objects.create(
            book=book,
            copy=c_loaned,
            member=b1,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now(),
            due_date=timezone.localdate() + timedelta(days=7),
        )
        Reservation.objects.create(
            book=book,
            member=b2,
            copy=c_held,
            status=ReservationStatus.READY,
            ready_at=timezone.now(),
            hold_expires_at=timezone.now() + timedelta(hours=48),
        )

        # Nobody is WAITING without a copy, so b1 can renew
        resp = _client_for(b1).post(reverse("v1:loan-renew", args=[loan.id]))
        assert resp.status_code == 200
        assert resp.data["renewal_count"] == 1
