from django.contrib import admin

from apps.settings_app.models import LibrarySettings


@admin.register(LibrarySettings)
class LibrarySettingsAdmin(admin.ModelAdmin):
    list_display = (
        "__str__",
        "loan_days",
        "max_active_loans",
        "max_renewals",
        "fine_per_day",
        "fine_block_limit",
        "reservation_hold_hours",
        "updated_at",
    )
    readonly_fields = ("updated_at",)

    def has_add_permission(self, request) -> bool:
        return not LibrarySettings.objects.exists()

    def has_delete_permission(self, request, obj=None) -> bool:
        return False
