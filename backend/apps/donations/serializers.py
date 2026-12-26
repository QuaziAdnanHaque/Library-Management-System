from rest_framework import serializers

from apps.catalog.models import Category, CopyCondition
from apps.catalog.validators import validate_isbn, validate_publication_year
from apps.donations.models import BookDonation


class BookDonationSerializer(serializers.ModelSerializer):
    donor_name = serializers.CharField(source="donor.get_full_name", read_only=True)
    donor_email = serializers.EmailField(source="donor.email", read_only=True)
    category_name = serializers.SerializerMethodField()
    reviewed_by_name = serializers.SerializerMethodField()
    received_by_name = serializers.SerializerMethodField()
    created_copy_barcode = serializers.SerializerMethodField()

    class Meta:
        model = BookDonation
        fields = (
            "id",
            "donor",
            "donor_name",
            "donor_email",
            "title",
            "authors_text",
            "isbn",
            "category",
            "category_name",
            "publisher",
            "publication_year",
            "condition",
            "donor_notes",
            "status",
            "review_notes",
            "reviewed_by",
            "reviewed_by_name",
            "reviewed_at",
            "received_by",
            "received_by_name",
            "received_at",
            "resolved_book",
            "created_copy",
            "created_copy_barcode",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_category_name(self, obj: BookDonation) -> str | None:
        return obj.category.name if obj.category else None

    def get_reviewed_by_name(self, obj: BookDonation) -> str | None:
        return obj.reviewed_by.get_full_name() if obj.reviewed_by else None

    def get_received_by_name(self, obj: BookDonation) -> str | None:
        return obj.received_by.get_full_name() if obj.received_by else None

    def get_created_copy_barcode(self, obj: BookDonation) -> str | None:
        return obj.created_copy.barcode if obj.created_copy else None


class BookDonationCreateSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=255)
    authors_text = serializers.CharField(max_length=500)
    isbn = serializers.CharField(max_length=17, required=False, allow_blank=True, allow_null=True, default=None)
    category = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.all(),
        required=False,
        allow_null=True,
        default=None,
    )
    publisher = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    publication_year = serializers.IntegerField(required=False, allow_null=True, default=None)
    condition = serializers.ChoiceField(choices=CopyCondition.choices, default=CopyCondition.GOOD)
    donor_notes = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_isbn(self, value: str | None) -> str | None:
        if value in (None, ""):
            return None
        validate_isbn(value)
        return value

    def validate_publication_year(self, value: int | None) -> int | None:
        validate_publication_year(value)
        return value


class DonationReviewSerializer(serializers.Serializer):
    review_notes = serializers.CharField(required=False, allow_blank=True, default="")


class DonationReceiveSerializer(serializers.Serializer):
    barcode = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    isbn = serializers.CharField(max_length=17, required=False, allow_blank=True, allow_null=True, default=None)
    category = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.all(),
        required=False,
        allow_null=True,
        default=None,
    )
    condition = serializers.ChoiceField(choices=CopyCondition.choices, required=False, allow_null=True, default=None)
    review_notes = serializers.CharField(required=False, allow_blank=True, default="")
