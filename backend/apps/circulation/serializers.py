from rest_framework import serializers

from apps.catalog.models import Book, CopyCondition
from apps.circulation.models import Fine, Loan


class FineSerializer(serializers.ModelSerializer):
    book_title = serializers.CharField(source="loan.book.title", read_only=True)
    copy_barcode = serializers.CharField(source="loan.copy.barcode", read_only=True, default=None)
    member_name = serializers.CharField(source="member.get_full_name", read_only=True)
    member_email = serializers.EmailField(source="member.email", read_only=True)
    resolved_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Fine
        fields = (
            "id",
            "loan",
            "book_title",
            "copy_barcode",
            "member",
            "member_name",
            "member_email",
            "reason",
            "days_overdue",
            "rate_per_day",
            "amount",
            "status",
            "resolved_by",
            "resolved_by_name",
            "resolved_at",
            "notes",
            "created_at",
        )
        read_only_fields = fields

    def get_resolved_by_name(self, obj: Fine) -> str | None:
        return obj.resolved_by.get_full_name() if obj.resolved_by else None


class FineActionSerializer(serializers.Serializer):
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class LoanSerializer(serializers.ModelSerializer):
    book_title = serializers.CharField(source="book.title", read_only=True)
    book_isbn = serializers.CharField(source="book.isbn", read_only=True, default=None)
    book_authors = serializers.SerializerMethodField()
    copy_barcode = serializers.SerializerMethodField()
    member_name = serializers.CharField(source="member.get_full_name", read_only=True)
    member_email = serializers.EmailField(source="member.email", read_only=True)
    issued_by_name = serializers.SerializerMethodField()
    received_by_name = serializers.SerializerMethodField()
    is_overdue = serializers.BooleanField(read_only=True)
    days_overdue = serializers.IntegerField(read_only=True)
    fine = serializers.SerializerMethodField()

    class Meta:
        model = Loan
        fields = (
            "id",
            "book",
            "book_title",
            "book_isbn",
            "book_authors",
            "copy",
            "copy_barcode",
            "member",
            "member_name",
            "member_email",
            "status",
            "requested_at",
            "issued_by",
            "issued_by_name",
            "issued_at",
            "due_date",
            "renewal_count",
            "renewed_at",
            "returned_at",
            "received_by",
            "received_by_name",
            "return_condition",
            "early_return_requested_at",
            "early_return_note",
            "notes",
            "rejection_reason",
            "is_overdue",
            "days_overdue",
            "fine",
        )
        read_only_fields = fields

    def get_book_authors(self, obj: Loan) -> list[str]:
        return [author.name for author in obj.book.authors.all()]

    def get_copy_barcode(self, obj: Loan) -> str | None:
        return obj.copy.barcode if obj.copy else None

    def get_issued_by_name(self, obj: Loan) -> str | None:
        return obj.issued_by.get_full_name() if obj.issued_by else None

    def get_received_by_name(self, obj: Loan) -> str | None:
        return obj.received_by.get_full_name() if obj.received_by else None

    def get_fine(self, obj: Loan) -> dict | None:
        fines = list(obj.fines.all())
        if not fines:
            return None
        fine = fines[0]
        return {
            "id": fine.id,
            "amount": str(fine.amount),
            "days_overdue": fine.days_overdue,
            "status": fine.status,
        }


class LoanRequestSerializer(serializers.Serializer):
    book_id = serializers.PrimaryKeyRelatedField(queryset=Book.objects.all(), source="book")


class LoanIssueSerializer(serializers.Serializer):
    copy_id = serializers.IntegerField(min_value=1, required=False, allow_null=True, default=None)
    barcode = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")


class LoanRejectSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class EarlyReturnRequestSerializer(serializers.Serializer):
    note = serializers.CharField(required=False, allow_blank=True, default="")


class LoanReturnSerializer(serializers.Serializer):
    condition = serializers.ChoiceField(choices=CopyCondition.choices, default=CopyCondition.GOOD)
    mark_lost = serializers.BooleanField(default=False)
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class LoanReturnResponseSerializer(serializers.Serializer):
    loan = LoanSerializer()
    fine = FineSerializer(allow_null=True)


class BorrowingStatusSerializer(serializers.Serializer):
    active_loans_count = serializers.IntegerField()
    requested_loans_count = serializers.IntegerField()
    max_active_loans = serializers.IntegerField()
    overdue_loans_count = serializers.IntegerField()
    unpaid_fines_total = serializers.DecimalField(max_digits=8, decimal_places=2)
    fine_block_limit = serializers.DecimalField(max_digits=8, decimal_places=2)
    is_blocked_overdue = serializers.BooleanField()
    is_blocked_fines = serializers.BooleanField()
    is_limit_reached = serializers.BooleanField()
    can_request_more = serializers.BooleanField()
