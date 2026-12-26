import pytest
from django.urls import reverse
from rest_framework import status

from apps.catalog.models import AcquisitionSource, Book, BookCopy, CopyCondition, CopyStatus
from apps.donations.models import BookDonation, DonationStatus
from apps.reservations.models import Reservation, ReservationStatus
from tests.factories import BookFactory, CategoryFactory, MemberFactory


@pytest.mark.django_db
class TestBookDonations:
    def test_donation_creates_book_and_copy_only_on_received(self, member, member_client, librarian_client):
        category = CategoryFactory(name="Software", slug="software")
        initial_books = Book.objects.count()
        initial_copies = BookCopy.objects.count()

        # Member submits donation (pending)
        submit = member_client.post(
            reverse("v1:donation-list"),
            {
                "title": "Clean Architecture",
                "authors_text": "Robert C. Martin",
                "isbn": "978-0-13-449416-6",
                "category": category.id,
                "publisher": "Pearson",
                "publication_year": 2017,
                "condition": CopyCondition.GOOD,
                "donor_notes": "Gently read hardcover",
            },
            format="json",
        )
        assert submit.status_code == status.HTTP_201_CREATED
        assert submit.data["status"] == DonationStatus.PENDING
        donation_id = submit.data["id"]

        # NO Book or BookCopy created while pending
        assert Book.objects.count() == initial_books
        assert BookCopy.objects.count() == initial_copies

        # Cannot jump pending -> received directly
        bad_jump = librarian_client.post(reverse("v1:donation-receive", args=[donation_id]), {}, format="json")
        assert bad_jump.status_code == status.HTTP_409_CONFLICT

        # Librarian approves donation (approved)
        approve = librarian_client.post(
            reverse("v1:donation-approve", args=[donation_id]),
            {"review_notes": "Please drop off at front desk."},
            format="json",
        )
        assert approve.status_code == status.HTTP_200_OK
        assert approve.data["status"] == DonationStatus.APPROVED

        # STILL NO Book or BookCopy created while approved
        assert Book.objects.count() == initial_books
        assert BookCopy.objects.count() == initial_copies

        # Librarian marks received -> creates Book + BookCopy
        receive = librarian_client.post(
            reverse("v1:donation-receive", args=[donation_id]),
            {"barcode": "DON-CLEAN-01", "condition": CopyCondition.FAIR},
            format="json",
        )
        assert receive.status_code == status.HTTP_200_OK
        assert receive.data["status"] == DonationStatus.RECEIVED
        assert receive.data["created_copy_barcode"] == "DON-CLEAN-01"

        assert Book.objects.count() == initial_books + 1
        assert BookCopy.objects.count() == initial_copies + 1

        created_book = Book.objects.get(isbn="9780134494166")
        assert created_book.title == "Clean Architecture"
        created_copy = BookCopy.objects.get(barcode="DON-CLEAN-01")
        assert created_copy.book_id == created_book.id
        assert created_copy.acquisition_source == AcquisitionSource.DONATION
        assert created_copy.condition == CopyCondition.FAIR
        assert created_copy.status == CopyStatus.AVAILABLE

        # Cannot receive a second time
        again = librarian_client.post(reverse("v1:donation-receive", args=[donation_id]), {}, format="json")
        assert again.status_code == status.HTTP_409_CONFLICT

    def test_rejected_donation_creates_nothing(self, member_client, librarian_client):
        initial_books = Book.objects.count()
        initial_copies = BookCopy.objects.count()

        submit = member_client.post(
            reverse("v1:donation-list"),
            {
                "title": "Water Damaged Novel",
                "authors_text": "Anonymous",
                "condition": CopyCondition.DAMAGED,
            },
            format="json",
        )
        donation_id = submit.data["id"]

        reject = librarian_client.post(
            reverse("v1:donation-reject", args=[donation_id]),
            {"review_notes": "Too damaged for circulation."},
            format="json",
        )
        assert reject.status_code == status.HTTP_200_OK
        assert reject.data["status"] == DonationStatus.REJECTED

        assert Book.objects.count() == initial_books
        assert BookCopy.objects.count() == initial_copies

        # Cannot approve or receive rejected donation
        assert librarian_client.post(reverse("v1:donation-approve", args=[donation_id]), {}, format="json").status_code == 409
        assert librarian_client.post(reverse("v1:donation-receive", args=[donation_id]), {}, format="json").status_code == 409

    def test_receive_existing_isbn_reuses_book_and_serves_waitlist(self, member_client, librarian_client):
        category = CategoryFactory(name="Sci-Fi", slug="scifi-don")
        existing_book = BookFactory(title="Dune", isbn="9780441172719", category=category)
        waiter = MemberFactory(email="waiter-don@library.test")
        res = Reservation.objects.create(book=existing_book, member=waiter, status=ReservationStatus.WAITING)

        initial_books = Book.objects.count()
        submit = member_client.post(
            reverse("v1:donation-list"),
            {
                "title": "Dune (Paperback Edition)",
                "authors_text": "Frank Herbert",
                "isbn": "978-0-441-17271-9",
                "condition": CopyCondition.GOOD,
            },
            format="json",
        )
        donation_id = submit.data["id"]
        librarian_client.post(reverse("v1:donation-approve", args=[donation_id]), {}, format="json")
        receive = librarian_client.post(reverse("v1:donation-receive", args=[donation_id]), {}, format="json")

        assert receive.status_code == status.HTTP_200_OK
        # Reused existing Book
        assert Book.objects.count() == initial_books
        assert receive.data["resolved_book"] == existing_book.id

        # Newly donated copy automatically promoted the waiting reservation!
        copy = BookCopy.objects.get(pk=receive.data["created_copy"])
        res.refresh_from_db()
        assert copy.status == CopyStatus.ON_HOLD
        assert res.status == ReservationStatus.READY
        assert res.copy_id == copy.id

    def test_donation_permissions_and_isolation(self, member_client, librarian_client):
        other = MemberFactory(email="other-donor@library.test")
        other_don = BookDonation.objects.create(
            donor=other,
            title="Private Donation",
            authors_text="Someone",
            condition=CopyCondition.GOOD,
        )

        # Librarian cannot submit donations as a member
        assert (
            librarian_client.post(
                reverse("v1:donation-list"),
                {"title": "X", "authors_text": "Y", "condition": CopyCondition.GOOD},
                format="json",
            ).status_code
            == 403
        )

        # Member cannot see other member's donation or approve/reject/receive
        assert member_client.get(reverse("v1:donation-detail", args=[other_don.id])).status_code == 404
        assert member_client.post(reverse("v1:donation-approve", args=[other_don.id]), {}, format="json").status_code == 403
        assert member_client.get(reverse("v1:donation-list")).data["count"] == 0
