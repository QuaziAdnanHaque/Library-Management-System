from rest_framework import serializers

from apps.catalog.models import Author, Book, BookCopy, Category, CopyCondition, CopyStatus
from apps.catalog.validators import validate_isbn, validate_publication_year


class CategorySerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(required=False, allow_blank=True)

    class Meta:
        model = Category
        fields = ("id", "name", "slug", "description")


class AuthorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Author
        fields = ("id", "name", "bio")


class BookCopySerializer(serializers.ModelSerializer):
    book_title = serializers.CharField(source="book.title", read_only=True)

    class Meta:
        model = BookCopy
        fields = (
            "id",
            "book",
            "book_title",
            "barcode",
            "condition",
            "status",
            "acquisition_source",
            "notes",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("created_at", "updated_at")


class BookCopyCreateSerializer(serializers.Serializer):
    book = serializers.PrimaryKeyRelatedField(queryset=Book.objects.all())
    barcode = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")
    condition = serializers.ChoiceField(choices=CopyCondition.choices, default=CopyCondition.GOOD)
    status = serializers.ChoiceField(choices=CopyStatus.choices, default=CopyStatus.AVAILABLE)
    notes = serializers.CharField(required=False, allow_blank=True, default="")


class BookCopyUpdateSerializer(serializers.Serializer):
    condition = serializers.ChoiceField(choices=CopyCondition.choices, required=False)
    status = serializers.ChoiceField(choices=CopyStatus.choices, required=False)
    notes = serializers.CharField(required=False, allow_blank=True)


class BookSerializer(serializers.ModelSerializer):
    category = CategorySerializer(read_only=True)
    authors = AuthorSerializer(many=True, read_only=True)
    total_copies = serializers.IntegerField(read_only=True)
    available_copies = serializers.IntegerField(read_only=True)
    on_hold_copies = serializers.IntegerField(read_only=True)
    borrowed_copies = serializers.IntegerField(read_only=True)
    waiting_count = serializers.IntegerField(read_only=True)
    is_available = serializers.SerializerMethodField()

    class Meta:
        model = Book
        fields = (
            "id",
            "title",
            "isbn",
            "category",
            "authors",
            "publisher",
            "publication_year",
            "description",
            "total_copies",
            "available_copies",
            "on_hold_copies",
            "borrowed_copies",
            "waiting_count",
            "is_available",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_is_available(self, obj: Book) -> bool:
        return bool(getattr(obj, "available_copies", 0) > 0)


class BookWriteSerializer(serializers.Serializer):
    title = serializers.CharField(max_length=255)
    isbn = serializers.CharField(max_length=17, required=False, allow_blank=True, allow_null=True, default=None)
    category = serializers.PrimaryKeyRelatedField(queryset=Category.objects.all())
    author_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        required=False,
        default=list,
    )
    author_names = serializers.ListField(
        child=serializers.CharField(max_length=150),
        required=False,
        default=list,
    )
    publisher = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    publication_year = serializers.IntegerField(required=False, allow_null=True, default=None)
    description = serializers.CharField(required=False, allow_blank=True, default="")

    def validate_isbn(self, value: str | None) -> str | None:
        if value in (None, ""):
            return None
        validate_isbn(value)
        return value

    def validate_publication_year(self, value: int | None) -> int | None:
        validate_publication_year(value)
        return value
