import os
from datetime import timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User, UserRole
from apps.catalog.models import (
    AcquisitionSource,
    Author,
    Book,
    BookCopy,
    Category,
    CopyCondition,
    CopyStatus,
)
from apps.circulation.models import Fine, FineReason, FineStatus, Loan, LoanStatus
from apps.donations.models import BookDonation, DonationStatus
from apps.reservations.models import Reservation, ReservationStatus
from apps.settings_app.models import LibrarySettings


class Command(BaseCommand):
    help = "Seed idempotent demo catalog, users, loans, fines, reservations, and donations."

    def add_arguments(self, parser) -> None:
        parser.add_argument(
            "--password",
            dest="password",
            default=os.environ.get("DEMO_USER_PASSWORD", ""),
            help="Password for demo accounts (or set DEMO_USER_PASSWORD env var).",
        )

    @transaction.atomic
    def handle(self, *args, **options) -> None:
        password: str = (options.get("password") or "").strip()
        if len(password) < 8:
            raise CommandError(
                "Provide a demo account password (>= 8 chars) via --password <value> or DEMO_USER_PASSWORD."
            )

        LibrarySettings.load()

        admin_user, created = User.objects.get_or_create(
            email="admin@athenaeum.local",
            defaults={
                "first_name": "System",
                "last_name": "Admin",
                "role": UserRole.ADMIN,
                "is_staff": True,
                "is_superuser": True,
            },
        )
        if created or not admin_user.has_usable_password():
            admin_user.set_password(password)
            admin_user.save(update_fields=["password"])

        librarian, created = User.objects.get_or_create(
            email="librarian@athenaeum.local",
            defaults={
                "first_name": "Grace",
                "last_name": "Hopper",
                "role": UserRole.LIBRARIAN,
                "is_staff": False,
                "is_superuser": False,
            },
        )
        if created or not librarian.has_usable_password():
            librarian.set_password(password)
            librarian.save(update_fields=["password"])

        member1, created = User.objects.get_or_create(
            email="member@athenaeum.local",
            defaults={
                "first_name": "Ada",
                "last_name": "Lovelace",
                "role": UserRole.MEMBER,
                "membership_number": "MEM-DEMO0001",
                "phone": "555-0101",
            },
        )
        if created or not member1.has_usable_password():
            member1.set_password(password)
            member1.save(update_fields=["password"])

        member2, created = User.objects.get_or_create(
            email="reader@athenaeum.local",
            defaults={
                "first_name": "Alan",
                "last_name": "Turing",
                "role": UserRole.MEMBER,
                "membership_number": "MEM-DEMO0002",
                "phone": "555-0102",
            },
        )
        if created or not member2.has_usable_password():
            member2.set_password(password)
            member2.save(update_fields=["password"])

        categories_spec = [
            ("Computer Science", "computer-science", "Programming, architecture, and algorithms."),
            ("Science Fiction", "science-fiction", "Speculative and classic science fiction."),
            ("History", "history", "World history and civilization."),
            ("Literature", "literature", "Classic and contemporary fiction."),
            ("Mathematics", "mathematics", "Pure and applied mathematics."),
        ]
        categories: dict[str, Category] = {}
        for name, slug, desc in categories_spec:
            cat, _ = Category.objects.get_or_create(slug=slug, defaults={"name": name, "description": desc})
            categories[slug] = cat

        books_spec = [
            {
                "title": "Effective Java",
                "isbn": "9780134685991",
                "category": "computer-science",
                "authors": ["Joshua Bloch"],
                "publisher": "Addison-Wesley",
                "year": 2018,
                "desc": "Best practices and idioms for the Java programming language.",
                "copies": [
                    ("DEMO-EJ-01", CopyCondition.NEW, CopyStatus.AVAILABLE),
                    ("DEMO-EJ-02", CopyCondition.GOOD, CopyStatus.AVAILABLE),
                ],
            },
            {
                "title": "Clean Architecture",
                "isbn": "9780134494166",
                "category": "computer-science",
                "authors": ["Robert C. Martin"],
                "publisher": "Pearson",
                "year": 2017,
                "desc": "A craftsman's guide to software structure and design.",
                "copies": [
                    ("DEMO-CA-01", CopyCondition.GOOD, CopyStatus.BORROWED),
                ],
            },
            {
                "title": "Designing Data-Intensive Applications",
                "isbn": "9781449373320",
                "category": "computer-science",
                "authors": ["Martin Kleppmann"],
                "publisher": "O'Reilly Media",
                "year": 2017,
                "desc": "Foundations of reliable, scalable, and maintainable systems.",
                "copies": [
                    ("DEMO-DD-01", CopyCondition.GOOD, CopyStatus.BORROWED),
                ],
            },
            {
                "title": "Dune",
                "isbn": "9780441172719",
                "category": "science-fiction",
                "authors": ["Frank Herbert"],
                "publisher": "Chilton Books",
                "year": 1965,
                "desc": "The desert planet Arrakis shapes the destiny of an interstellar empire.",
                "copies": [
                    ("DEMO-DN-01", CopyCondition.GOOD, CopyStatus.AVAILABLE),
                    ("DEMO-DN-02", CopyCondition.FAIR, CopyStatus.DAMAGED),
                ],
            },
            {
                "title": "Foundation",
                "isbn": "9780553293357",
                "category": "science-fiction",
                "authors": ["Isaac Asimov"],
                "publisher": "Gnome Press",
                "year": 1951,
                "desc": "Psychohistory predicts the fall and rebirth of a galactic empire.",
                "copies": [
                    ("DEMO-FD-01", CopyCondition.GOOD, CopyStatus.ON_HOLD),
                ],
            },
            {
                "title": "Sapiens",
                "isbn": "9780062316097",
                "category": "history",
                "authors": ["Yuval Noah Harari"],
                "publisher": "Harper",
                "year": 2015,
                "desc": "A brief history of humankind from early ancestors to modern society.",
                "copies": [
                    ("DEMO-SP-01", CopyCondition.NEW, CopyStatus.AVAILABLE),
                ],
            },
            {
                "title": "Gödel, Escher, Bach",
                "isbn": "9780465026562",
                "category": "mathematics",
                "authors": ["Douglas Hofstadter"],
                "publisher": "Basic Books",
                "year": 1979,
                "desc": "Self-reference, symmetry, and cognition across math, art, and music.",
                "copies": [
                    ("DEMO-GB-01", CopyCondition.GOOD, CopyStatus.AVAILABLE),
                ],
            },
            {
                "title": "Pride and Prejudice",
                "isbn": "9780141439518",
                "category": "literature",
                "authors": ["Jane Austen"],
                "publisher": "Penguin Classics",
                "year": 1813,
                "desc": "A classic comedy of manners, pride, and first impressions.",
                "copies": [
                    ("DEMO-PP-01", CopyCondition.GOOD, CopyStatus.AVAILABLE),
                ],
            },
        ]

        books: dict[str, Book] = {}
        copies: dict[str, BookCopy] = {}
        for spec in books_spec:
            book, _ = Book.objects.get_or_create(
                isbn=spec["isbn"],
                defaults={
                    "title": spec["title"],
                    "category": categories[spec["category"]],
                    "publisher": spec["publisher"],
                    "publication_year": spec["year"],
                    "description": spec["desc"],
                },
            )
            author_objs = []
            for author_name in spec["authors"]:
                author, _ = Author.objects.get_or_create(name=author_name)
                author_objs.append(author)
            book.authors.set(author_objs)
            books[spec["isbn"]] = book

            for barcode, condition, copy_status in spec["copies"]:
                copy, _ = BookCopy.objects.get_or_create(
                    barcode=barcode,
                    defaults={
                        "book": book,
                        "condition": condition,
                        "status": copy_status,
                        "acquisition_source": AcquisitionSource.PURCHASE,
                    },
                )
                copies[barcode] = copy

        today = timezone.localdate()
        now = timezone.now()

        # Pending loan request for member1 (Effective Java)
        if not Loan.objects.filter(member=member1, book=books["9780134685991"], status__in=[LoanStatus.REQUESTED, LoanStatus.ACTIVE]).exists():
            Loan.objects.create(
                book=books["9780134685991"],
                member=member1,
                status=LoanStatus.REQUESTED,
            )

        # Active on-time loan for member1 (Clean Architecture)
        if not Loan.objects.filter(copy=copies["DEMO-CA-01"], status=LoanStatus.ACTIVE).exists():
            Loan.objects.create(
                book=books["9780134494166"],
                copy=copies["DEMO-CA-01"],
                member=member1,
                status=LoanStatus.ACTIVE,
                issued_by=librarian,
                issued_at=now - timedelta(days=4),
                due_date=today + timedelta(days=10),
            )

        # Overdue loan for member2 (Designing Data-Intensive Applications)
        if not Loan.objects.filter(copy=copies["DEMO-DD-01"], status=LoanStatus.ACTIVE).exists():
            overdue_loan = Loan.objects.create(
                book=books["9781449373320"],
                copy=copies["DEMO-DD-01"],
                member=member2,
                status=LoanStatus.ACTIVE,
                issued_by=librarian,
                issued_at=now - timedelta(days=19),
                due_date=today - timedelta(days=5),
            )
            Fine.objects.get_or_create(
                loan=overdue_loan,
                reason=FineReason.OVERDUE,
                defaults={
                    "member": member2,
                    "days_overdue": 5,
                    "rate_per_day": Decimal("1.00"),
                    "amount": Decimal("5.00"),
                    "status": FineStatus.UNPAID,
                    "notes": "Seeded sample overdue fine.",
                },
            )

        # Ready hold on Foundation for member1
        if not Reservation.objects.filter(copy=copies["DEMO-FD-01"], status=ReservationStatus.READY).exists():
            Reservation.objects.create(
                book=books["9780553293357"],
                member=member1,
                copy=copies["DEMO-FD-01"],
                status=ReservationStatus.READY,
                ready_at=now - timedelta(hours=2),
                hold_expires_at=now + timedelta(hours=46),
            )

        # Sample waiting reservation for member2 on Clean Architecture
        if not Reservation.objects.filter(
            book=books["9780134494166"],
            member=member2,
            status__in=[ReservationStatus.WAITING, ReservationStatus.READY],
        ).exists():
            Reservation.objects.create(
                book=books["9780134494166"],
                member=member2,
                status=ReservationStatus.WAITING,
            )

        # Sample donations (pending, approved, rejected)
        BookDonation.objects.get_or_create(
            donor=member1,
            title="The Pragmatic Programmer",
            defaults={
                "authors_text": "David Thomas, Andrew Hunt",
                "isbn": "9780135957059",
                "category": categories["computer-science"],
                "publisher": "Addison-Wesley",
                "publication_year": 2019,
                "condition": CopyCondition.GOOD,
                "donor_notes": "20th Anniversary Edition hardcover.",
                "status": DonationStatus.PENDING,
            },
        )
        BookDonation.objects.get_or_create(
            donor=member2,
            title="Neuromancer",
            defaults={
                "authors_text": "William Gibson",
                "isbn": "9780441569595",
                "category": categories["science-fiction"],
                "condition": CopyCondition.FAIR,
                "status": DonationStatus.APPROVED,
                "reviewed_by": librarian,
                "reviewed_at": now - timedelta(days=1),
                "review_notes": "Approved — drop off at front desk.",
            },
        )

        self.stdout.write(
            self.style.SUCCESS(
                "Seed complete: 4 users, 5 categories, 8 books, 10 copies, loans, fine, reservations, and donations."
            )
        )
