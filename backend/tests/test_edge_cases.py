import importlib
import os
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from io import StringIO
from unittest.mock import patch

import pytest
from django.core.exceptions import ImproperlyConfigured
from django.core.management import call_command
from django.db import close_old_connections, connection
from django.urls import reverse
from django.utils import timezone

from apps.catalog.models import Book, BookCopy, CopyCondition, CopyStatus
from apps.donations.models import BookDonation, DonationStatus
from apps.reservations.models import Reservation, ReservationStatus
from apps.reservations.services import expire_ready_reservations
from tests.factories import BookCopyFactory, BookFactory, MemberFactory


@pytest.mark.django_db
class TestSeedAndEdgeCases:
    def test_seed_demo_data_is_idempotent(self):
        out1 = StringIO()
        call_command("seed_demo_data", "--password", "DemoPass2026!", stdout=out1)
        from apps.accounts.models import User

        assert User.objects.get(email="member@athenaeum.local").check_password("DemoPass2026!")
        assert User.objects.get(email="admin@athenaeum.local").check_password("DemoPass2026!")
        books_after_first = Book.objects.count()
        copies_after_first = BookCopy.objects.count()
        donations_after_first = BookDonation.objects.count()

        out2 = StringIO()
        call_command("seed_demo_data", "--password", "DemoPass2026!", stdout=out2)
        assert Book.objects.count() == books_after_first
        assert BookCopy.objects.count() == copies_after_first
        assert BookDonation.objects.count() == donations_after_first

    def test_receive_new_isbnless_donation_requires_category(self, member, librarian_client):
        donation = BookDonation.objects.create(
            donor=member,
            title="Vintage Uncatalogued Essay",
            authors_text="Anonymous",
            isbn=None,
            category=None,
            condition=CopyCondition.FAIR,
            status=DonationStatus.APPROVED,
        )
        resp = librarian_client.post(reverse("v1:donation-receive", args=[donation.id]), {}, format="json")
        assert resp.status_code == 400
        assert resp.data["error"]["code"] == "category_required"

    def test_prod_settings_rejects_missing_or_weak_secret(self):
        import sys

        with patch.dict(
            os.environ,
            {
                "DJANGO_SECRET_KEY": "short",
                "DJANGO_ALLOWED_HOSTS": "library.example.com",
                "POSTGRES_PASSWORD": "strong-password",
            },
            clear=False,
        ):
            sys.modules.pop("config.settings.prod", None)
            import config.settings.base as base_mod

            importlib.reload(base_mod)
            with pytest.raises(ImproperlyConfigured):
                importlib.import_module("config.settings.prod")


@pytest.mark.concurrency
@pytest.mark.django_db(transaction=True)
class TestReservationExpiryConcurrency:
    def test_concurrent_expiry_runs_promote_next_member_exactly_once(self):
        m1 = MemberFactory(email="exp-c1@library.test")
        m2 = MemberFactory(email="exp-c2@library.test")
        book = BookFactory()
        copy = BookCopyFactory(book=book, barcode="EXP-CONC-1", status=CopyStatus.ON_HOLD)

        r1 = Reservation.objects.create(
            book=book,
            member=m1,
            copy=copy,
            status=ReservationStatus.READY,
            ready_at=timezone.now() - timedelta(hours=50),
            hold_expires_at=timezone.now() - timedelta(hours=2),
        )
        r2 = Reservation.objects.create(
            book=book,
            member=m2,
            status=ReservationStatus.WAITING,
            created_at=timezone.now() - timedelta(hours=10),
        )

        barrier = threading.Barrier(2)

        def run_expiry(_: int) -> dict[str, int]:
            close_old_connections()
            try:
                barrier.wait(timeout=5)
                return expire_ready_reservations()
            finally:
                connection.close()

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(run_expiry, [1, 2]))

        assert sum(r["expired"] for r in results) == 1
        assert sum(r["reassigned"] for r in results) == 1
        assert sum(r["released"] for r in results) == 0

        r1.refresh_from_db()
        r2.refresh_from_db()
        copy.refresh_from_db()
        assert r1.status == ReservationStatus.EXPIRED
        assert r2.status == ReservationStatus.READY
        assert r2.copy_id == copy.id
        assert copy.status == CopyStatus.ON_HOLD
