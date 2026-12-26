import django_filters
from django.db.models import Q

from apps.catalog.models import Book, BookCopy
from apps.catalog.validators import normalize_isbn


class BookFilter(django_filters.FilterSet):
    category = django_filters.CharFilter(method="filter_category")
    available = django_filters.BooleanFilter(method="filter_available")
    search = django_filters.CharFilter(method="filter_search")

    class Meta:
        model = Book
        fields = ["category", "available", "search"]

    def filter_category(self, queryset, name, value):
        cleaned = (value or "").strip()
        if not cleaned:
            return queryset
        if cleaned.isdigit():
            return queryset.filter(category_id=int(cleaned))
        return queryset.filter(category__slug=cleaned)

    def filter_available(self, queryset, name, value):
        if value is True:
            return queryset.filter(available_copies__gt=0)
        if value is False:
            return queryset.filter(available_copies=0)
        return queryset

    def filter_search(self, queryset, name, value):
        term = (value or "").strip()
        if not term:
            return queryset
        normalized = normalize_isbn(term)
        query = Q(title__icontains=term) | Q(authors__name__icontains=term)
        if normalized:
            query |= Q(isbn__icontains=normalized)
        return queryset.filter(query).distinct()


class BookCopyFilter(django_filters.FilterSet):
    class Meta:
        model = BookCopy
        fields = ["book", "status", "condition", "acquisition_source"]
