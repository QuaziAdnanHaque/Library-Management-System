from django.contrib import admin

from apps.reservations.models import Reservation


@admin.register(Reservation)
class ReservationAdmin(admin.ModelAdmin):
    list_display = ("id", "book", "member", "copy", "status", "created_at", "ready_at", "hold_expires_at")
    list_filter = ("status",)
    search_fields = ("book__title", "member__email", "copy__barcode")
    raw_id_fields = ("book", "member", "copy")
