from rest_framework import serializers

from apps.settings_app.models import LibrarySettings


class PublicLibrarySettingsSerializer(serializers.ModelSerializer):
    currency = serializers.SerializerMethodField()

    class Meta:
        model = LibrarySettings
        fields = (
            "loan_days",
            "max_active_loans",
            "max_renewals",
            "fine_per_day",
            "fine_block_limit",
            "reservation_hold_hours",
            "currency",
        )
        read_only_fields = fields

    def get_currency(self, obj: LibrarySettings) -> str:
        return "USD"
