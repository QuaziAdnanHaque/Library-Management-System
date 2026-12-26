from django.contrib import admin

from apps.donations.models import BookDonation


@admin.register(BookDonation)
class BookDonationAdmin(admin.ModelAdmin):
    list_display = ("id", "title", "donor", "condition", "status", "resolved_book", "created_copy", "created_at")
    list_filter = ("status", "condition")
    search_fields = ("title", "authors_text", "isbn", "donor__email")
    raw_id_fields = ("donor", "reviewed_by", "received_by", "resolved_book", "created_copy")
