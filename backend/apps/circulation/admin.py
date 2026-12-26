from django.contrib import admin

from apps.circulation.models import Fine, Loan


@admin.register(Loan)
class LoanAdmin(admin.ModelAdmin):
    list_display = ("id", "book", "copy", "member", "status", "due_date", "renewal_count", "issued_at", "returned_at")
    list_filter = ("status", "due_date")
    search_fields = ("book__title", "copy__barcode", "member__email")
    raw_id_fields = ("book", "copy", "member", "issued_by", "received_by")


@admin.register(Fine)
class FineAdmin(admin.ModelAdmin):
    list_display = ("id", "loan", "member", "days_overdue", "rate_per_day", "amount", "status", "resolved_at")
    list_filter = ("status", "reason")
    search_fields = ("member__email", "loan__book__title")
    raw_id_fields = ("loan", "member", "resolved_by")
