import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from django.db import close_old_connections, connection
from django.utils import timezone

from apps.catalog.models import CopyCondition, CopyStatus
from apps.circulation.models import Fine, Loan, LoanStatus
from apps.circulation.services import issue_loan, return_loan
from apps.core.exceptions import ConflictError, InvalidStateTransitionError
from tests.factories import BookCopyFactory, BookFactory, LibrarianFactory, MemberFactory


@pytest.mark.concurrency
@pytest.mark.django_db(transaction=True)
class TestCirculationConcurrency:
    def test_concurrent_issue_same_copy_allows_exactly_one_winner(self):
        librarian = LibrarianFactory(email="conc-lib@library.test")
        member1 = MemberFactory(email="conc-m1@library.test")
        member2 = MemberFactory(email="conc-m2@library.test")
        book = BookFactory()
        copy = BookCopyFactory(book=book, barcode="CONC-001", status=CopyStatus.AVAILABLE)

        loan1 = Loan.objects.create(book=book, member=member1, status=LoanStatus.REQUESTED)
        loan2 = Loan.objects.create(book=book, member=member2, status=LoanStatus.REQUESTED)

        barrier = threading.Barrier(2)

        def attempt_issue(loan_id: int) -> str:
            close_old_connections()
            try:
                barrier.wait(timeout=5)
                issue_loan(loan_id=loan_id, librarian=librarian, copy_id=copy.id)
                return "success"
            except ConflictError:
                return "conflict"
            finally:
                connection.close()

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt_issue, [loan1.id, loan2.id]))

        assert sorted(results) == ["conflict", "success"]
        copy.refresh_from_db()
        assert copy.status == CopyStatus.BORROWED
        assert Loan.objects.filter(copy=copy, status=LoanStatus.ACTIVE).count() == 1
        assert Loan.objects.filter(id__in=[loan1.id, loan2.id], status=LoanStatus.REQUESTED).count() == 1

    def test_concurrent_return_same_loan_creates_at_most_one_fine(self):
        librarian = LibrarianFactory(email="conc-ret-lib@library.test")
        member = MemberFactory(email="conc-ret-m@library.test")
        book = BookFactory()
        copy = BookCopyFactory(book=book, barcode="CONC-RET-001", status=CopyStatus.BORROWED)
        loan = Loan.objects.create(
            book=book,
            copy=copy,
            member=member,
            status=LoanStatus.ACTIVE,
            issued_at=timezone.now() - timedelta(days=18),
            due_date=timezone.localdate() - timedelta(days=4),
        )

        barrier = threading.Barrier(2)

        def attempt_return(_: int) -> str:
            close_old_connections()
            try:
                barrier.wait(timeout=5)
                return_loan(loan_id=loan.id, librarian=librarian, condition=CopyCondition.GOOD)
                return "success"
            except InvalidStateTransitionError:
                return "already_returned"
            finally:
                connection.close()

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt_return, [1, 2]))

        assert sorted(results) == ["already_returned", "success"]
        assert Fine.objects.filter(loan=loan).count() == 1
        copy.refresh_from_db()
        assert copy.status == CopyStatus.AVAILABLE
