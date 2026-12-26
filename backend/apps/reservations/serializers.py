from rest_framework import serializers

from apps.catalog.models import Book
from apps.reservations.models import Reservation


class ReservationSerializer(serializers.ModelSerializer):
    book_title = serializers.CharField(source="book.title", read_only=True)
    book_isbn = serializers.CharField(source="book.isbn", read_only=True, default=None)
    copy_barcode = serializers.SerializerMethodField()
    member_name = serializers.CharField(source="member.get_full_name", read_only=True)
    member_email = serializers.EmailField(source="member.email", read_only=True)
    queue_position = serializers.IntegerField(read_only=True, allow_null=True)

    class Meta:
        model = Reservation
        fields = (
            "id",
            "book",
            "book_title",
            "book_isbn",
            "copy",
            "copy_barcode",
            "member",
            "member_name",
            "member_email",
            "status",
            "queue_position",
            "created_at",
            "ready_at",
            "hold_expires_at",
            "fulfilled_at",
            "cancelled_at",
        )
        read_only_fields = fields

    def get_copy_barcode(self, obj: Reservation) -> str | None:
        return obj.copy.barcode if obj.copy else None


class ReservationCreateSerializer(serializers.Serializer):
    book_id = serializers.PrimaryKeyRelatedField(queryset=Book.objects.all(), source="book")
