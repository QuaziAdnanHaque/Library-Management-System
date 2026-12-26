import django_filters
from django.db.models import Q
from django.utils import timezone

from apps.circulation.models import Fine, Loan, LoanStatus


class LoanFilter(django_filters.FilterSet):
    overdue = django_filters.BooleanFilter(method="filter_overdue")
    early_return_requested = django_filters.BooleanFilter(method="filter_early_return_requested")
    search = django_filters.CharFilter(method="filter_search")

    class Meta:
        model = Loan
        fields = ["status", "member", "book", "overdue", "early_return_requested", "search"]

    def filter_overdue(self, queryset, name, value):
        today = timezone.localdate()
        if value is True:
            return queryset.filter(status=LoanStatus.ACTIVE, due_date__lt=today)
        if value is False:
            return queryset.exclude(status=LoanStatus.ACTIVE, due_date__lt=today)
        return queryset

    def filter_early_return_requested(self, queryset, name, value):
        if value is True:
            return queryset.filter(status=LoanStatus.ACTIVE, early_return_requested_at__isnull=False)
        if value is False:
            return queryset.filter(early_return_requested_at__isnull=True)
        return queryset

    def filter_search(self, queryset, name, value):
        term = (value or "").strip()
        if not term:
            return queryset
        return queryset.filter(
            Q(book__title__icontains=term)
            | Q(book__isbn__icontains=term)
            | Q(copy__barcode__icontains=term)
            | Q(member__email__icontains=term)
            | Q(member__first_name__icontains=term)
            | Q(member__last_name__icontains=term)
        )


class FineFilter(django_filters.FilterSet):
    class Meta:
        model = Fine
        fields = ["status", "member"]
