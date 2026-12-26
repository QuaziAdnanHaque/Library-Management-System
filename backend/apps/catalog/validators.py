import re
from datetime import date

from django.core.exceptions import ValidationError

ISBN_CLEAN_RE = re.compile(r"[\s-]+")


def normalize_isbn(value: str) -> str:
    """Strip whitespace and hyphens and uppercase trailing check character."""
    return ISBN_CLEAN_RE.sub("", value.strip()).upper()


def _is_valid_isbn10(isbn: str) -> bool:
    if len(isbn) != 10 or not isbn[:9].isdigit():
        return False
    if not (isbn[9].isdigit() or isbn[9] == "X"):
        return False
    total = sum((10 - i) * int(ch) for i, ch in enumerate(isbn[:9]))
    check = 10 if isbn[9] == "X" else int(isbn[9])
    return (total + check) % 11 == 0


def _is_valid_isbn13(isbn: str) -> bool:
    if len(isbn) != 13 or not isbn.isdigit():
        return False
    total = sum((1 if i % 2 == 0 else 3) * int(ch) for i, ch in enumerate(isbn[:12]))
    check = (10 - (total % 10)) % 10
    return check == int(isbn[12])


def validate_isbn(value: str | None) -> None:
    if value in (None, ""):
        return
    normalized = normalize_isbn(value)
    if not (_is_valid_isbn10(normalized) or _is_valid_isbn13(normalized)):
        raise ValidationError("Enter a valid ISBN-10 or ISBN-13.")


def validate_publication_year(value: int | None) -> None:
    if value is None:
        return
    max_year = date.today().year + 1
    if value < 1400 or value > max_year:
        raise ValidationError(f"Publication year must be between 1400 and {max_year}.")
