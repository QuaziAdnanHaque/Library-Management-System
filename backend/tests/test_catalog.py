import pytest
from django.core.exceptions import ValidationError
from django.urls import reverse
from rest_framework import status

from apps.catalog.models import BookCopy, CopyCondition, CopyStatus
from apps.catalog.validators import normalize_isbn, validate_isbn
from tests.factories import AuthorFactory, BookCopyFactory, BookFactory, CategoryFactory


class TestIsbnValidation:
    @pytest.mark.parametrize(
        "isbn",
        [
            "978-0-13-468599-1",
            "9780134685991",
            "0-306-40615-2",
            "0306406152",
            "0-8044-2957-X",
            "080442957x",
        ],
    )
    def test_valid_isbns_pass(self, isbn):
        validate_isbn(isbn)
        assert "-" not in normalize_isbn(isbn)

    @pytest.mark.parametrize(
        "isbn",
        [
            "12345",
            "978-0-13-468599-2",  # bad ISBN-13 checksum
            "0-306-40615-3",      # bad ISBN-10 checksum
            "abcdefghij",
            "978013468599X",
        ],
    )
    def test_invalid_isbns_fail(self, isbn):
        with pytest.raises(ValidationError):
            validate_isbn(isbn)


@pytest.mark.django_db
class TestCatalogPermissions:
    def test_catalog_read_is_public_but_copies_are_staff_only(self, api_client, member_client, librarian_client):
        book = BookFactory()
        BookCopyFactory(book=book)

        assert api_client.get(reverse("v1:book-list")).status_code == status.HTTP_200_OK
        assert api_client.get(reverse("v1:book-detail", args=[book.id])).status_code == status.HTTP_200_OK
        assert api_client.get(reverse("v1:category-list")).status_code == status.HTTP_200_OK
        assert api_client.get(reverse("v1:author-list")).status_code == status.HTTP_200_OK

        # Members and anonymous users cannot access physical copy endpoints
        assert api_client.get(reverse("v1:book-copies", args=[book.id])).status_code == status.HTTP_401_UNAUTHORIZED
        assert member_client.get(reverse("v1:book-copies", args=[book.id])).status_code == status.HTTP_403_FORBIDDEN
        assert member_client.get(reverse("v1:copy-list")).status_code == status.HTTP_403_FORBIDDEN

        # Librarians can inspect copies
        copies_resp = librarian_client.get(reverse("v1:book-copies", args=[book.id]))
        assert copies_resp.status_code == status.HTTP_200_OK
        assert len(copies_resp.data) == 1

    def test_member_cannot_mutate_catalog(self, member_client):
        cat = CategoryFactory()
        book = BookFactory(category=cat)

        assert member_client.post(reverse("v1:category-list"), {"name": "Sci-Fi"}, format="json").status_code == 403
        assert member_client.post(reverse("v1:author-list"), {"name": "Frank Herbert"}, format="json").status_code == 403
        assert (
            member_client.post(
                reverse("v1:book-list"),
                {"title": "Dune", "category": cat.id, "author_names": ["Frank Herbert"]},
                format="json",
            ).status_code
            == 403
        )
        assert member_client.delete(reverse("v1:book-detail", args=[book.id])).status_code == 403
        assert (
            member_client.post(
                reverse("v1:copy-list"),
                {"book": book.id, "barcode": "TEST-1"},
                format="json",
            ).status_code
            == 403
        )


@pytest.mark.django_db
class TestCatalogCrudSearchAndCounts:
    def test_librarian_creates_book_and_copies_with_normalized_isbn(self, librarian_client, admin_client):
        cat_resp = librarian_client.post(
            reverse("v1:category-list"),
            {"name": "Computer Science", "description": "Computing books"},
            format="json",
        )
        assert cat_resp.status_code == status.HTTP_201_CREATED
        cat_id = cat_resp.data["id"]

        book_resp = librarian_client.post(
            reverse("v1:book-list"),
            {
                "title": "Effective Java",
                "isbn": "978-0-13-468599-1",
                "category": cat_id,
                "author_names": ["Joshua Bloch"],
                "publication_year": 2018,
            },
            format="json",
        )
        assert book_resp.status_code == status.HTTP_201_CREATED
        assert book_resp.data["isbn"] == "9780134685991"
        assert book_resp.data["total_copies"] == 0
        assert book_resp.data["available_copies"] == 0
        assert book_resp.data["is_available"] is False
        book_id = book_resp.data["id"]

        # Duplicate ISBN returns 409 conflict
        dup = librarian_client.post(
            reverse("v1:book-list"),
            {
                "title": "Effective Java Duplicate",
                "isbn": "9780134685991",
                "category": cat_id,
                "author_names": ["Joshua Bloch"],
            },
            format="json",
        )
        assert dup.status_code == status.HTTP_409_CONFLICT
        assert dup.data["error"]["code"] == "isbn_already_exists"

        # Add 2 copies (one available, one damaged)
        c1 = librarian_client.post(
            reverse("v1:copy-list"),
            {"book": book_id, "barcode": "EJ-001", "condition": CopyCondition.NEW},
            format="json",
        )
        c2 = admin_client.post(
            reverse("v1:copy-list"),
            {"book": book_id, "barcode": "EJ-002", "condition": CopyCondition.DAMAGED},
            format="json",
        )
        assert c1.status_code == status.HTTP_201_CREATED
        assert c1.data["status"] == CopyStatus.AVAILABLE
        assert c2.status_code == status.HTTP_201_CREATED
        assert c2.data["status"] == CopyStatus.DAMAGED

        detail = librarian_client.get(reverse("v1:book-detail", args=[book_id]))
        assert detail.data["total_copies"] == 2
        assert detail.data["available_copies"] == 1
        assert detail.data["is_available"] is True

        # Cannot manually set borrowed or on_hold
        bad_status = librarian_client.patch(
            reverse("v1:copy-detail", args=[c1.data["id"]]),
            {"status": CopyStatus.BORROWED},
            format="json",
        )
        assert bad_status.status_code == status.HTTP_400_BAD_REQUEST
        assert bad_status.data["error"]["code"] == "invalid_manual_status"

        # Cannot delete category in use or book with copies
        assert librarian_client.delete(reverse("v1:category-detail", args=[cat_id])).status_code == 409
        assert librarian_client.delete(reverse("v1:book-detail", args=[book_id])).status_code == 409

    def test_exact_counts_with_multiple_authors_and_copies(self, api_client):
        a1 = AuthorFactory(name="Author One")
        a2 = AuthorFactory(name="Author Two")
        a3 = AuthorFactory(name="Author Three")
        book = BookFactory(authors=[a1, a2, a3])
        BookCopyFactory(book=book, status=CopyStatus.AVAILABLE)
        BookCopyFactory(book=book, status=CopyStatus.AVAILABLE)
        BookCopyFactory(book=book, status=CopyStatus.BORROWED)
        BookCopyFactory(book=book, status=CopyStatus.ON_HOLD)
        BookCopyFactory(book=book, status=CopyStatus.LOST)

        resp = api_client.get(reverse("v1:book-detail", args=[book.id]))
        assert resp.status_code == status.HTTP_200_OK
        assert resp.data["total_copies"] == 5
        assert resp.data["available_copies"] == 2
        assert resp.data["borrowed_copies"] == 1
        assert resp.data["on_hold_copies"] == 1

    def test_search_filter_and_pagination(self, api_client):
        sci_fi = CategoryFactory(name="Science Fiction", slug="sci-fi")
        history = CategoryFactory(name="History", slug="history")
        herbert = AuthorFactory(name="Frank Herbert")
        asimov = AuthorFactory(name="Isaac Asimov")

        b1 = BookFactory(title="Dune", isbn="9780441172719", category=sci_fi, authors=[herbert])
        b2 = BookFactory(title="Foundation", isbn="9780553293357", category=sci_fi, authors=[asimov])
        b3 = BookFactory(title="Sapiens", isbn="9780062316097", category=history, authors=[AuthorFactory(name="Yuval Harari")])

        BookCopyFactory(book=b1, status=CopyStatus.AVAILABLE)
        BookCopyFactory(book=b2, status=CopyStatus.BORROWED)
        BookCopyFactory(book=b3, status=CopyStatus.AVAILABLE)

        # Search by title
        r_title = api_client.get(reverse("v1:book-list"), {"search": "dune"})
        assert [b["id"] for b in r_title.data["results"]] == [b1.id]

        # Search by author
        r_author = api_client.get(reverse("v1:book-list"), {"search": "asimov"})
        assert [b["id"] for b in r_author.data["results"]] == [b2.id]

        # Search by hyphenated ISBN
        r_isbn = api_client.get(reverse("v1:book-list"), {"search": "978-0-553-29335-7"})
        assert [b["id"] for b in r_isbn.data["results"]] == [b2.id]

        # Filter by category slug
        r_cat = api_client.get(reverse("v1:book-list"), {"category": "sci-fi"})
        assert r_cat.data["count"] == 2

        # Filter by availability
        r_avail = api_client.get(reverse("v1:book-list"), {"available": "true"})
        assert {b["id"] for b in r_avail.data["results"]} == {b1.id, b3.id}

        r_unavail = api_client.get(reverse("v1:book-list"), {"available": "false"})
        assert [b["id"] for b in r_unavail.data["results"]] == [b2.id]

        # Pagination
        r_page = api_client.get(reverse("v1:book-list"), {"page_size": 2, "page": 1})
        assert r_page.data["count"] == 3
        assert len(r_page.data["results"]) == 2
        assert r_page.data["next"] is not None

    def test_no_n_plus_one_queries_on_book_list(self, api_client, django_assert_max_num_queries):
        cat = CategoryFactory()
        for i in range(10):
            book = BookFactory(
                title=f"Book {i:02d}",
                category=cat,
                authors=[AuthorFactory(), AuthorFactory()],
            )
            BookCopyFactory(book=book, status=CopyStatus.AVAILABLE)
            BookCopyFactory(book=book, status=CopyStatus.BORROWED)

        # Expect: 1 COUNT query + 1 main SELECT (with subqueries + category join) + 1 prefetch authors = 3 queries
        with django_assert_max_num_queries(4):
            resp = api_client.get(reverse("v1:book-list"), {"page_size": 12})
        assert resp.status_code == status.HTTP_200_OK
        assert len(resp.data["results"]) == 10
        assert all(len(item["authors"]) == 2 for item in resp.data["results"])
