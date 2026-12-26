from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.catalog import services
from apps.catalog.filters import BookCopyFilter, BookFilter
from apps.catalog.models import Author, BookCopy, Category
from apps.catalog.selectors import get_books_queryset
from apps.catalog.serializers import (
    AuthorSerializer,
    BookCopyCreateSerializer,
    BookCopySerializer,
    BookCopyUpdateSerializer,
    BookSerializer,
    BookWriteSerializer,
    CategorySerializer,
)
from apps.core.permissions import IsLibrarianOrAdmin


class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer
    search_fields = ["name", "description"]
    ordering_fields = ["name"]
    pagination_class = None

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsLibrarianOrAdmin()]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        category = services.create_category(**serializer.validated_data)
        return Response(self.get_serializer(category).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        category = services.update_category(instance, **serializer.validated_data)
        return Response(self.get_serializer(category).data)

    def destroy(self, request, *args, **kwargs):
        services.delete_category(self.get_object())
        return Response(status=status.HTTP_204_NO_CONTENT)


class AuthorViewSet(viewsets.ModelViewSet):
    queryset = Author.objects.all()
    serializer_class = AuthorSerializer
    search_fields = ["name"]
    ordering_fields = ["name"]

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsLibrarianOrAdmin()]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        author = services.create_author(**serializer.validated_data)
        return Response(self.get_serializer(author).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        author = services.update_author(instance, **serializer.validated_data)
        return Response(self.get_serializer(author).data)

    def destroy(self, request, *args, **kwargs):
        services.delete_author(self.get_object())
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema_view(
    create=extend_schema(request=BookWriteSerializer, responses={201: BookSerializer}),
    update=extend_schema(request=BookWriteSerializer, responses={200: BookSerializer}),
    partial_update=extend_schema(request=BookWriteSerializer, responses={200: BookSerializer}),
)
class BookViewSet(viewsets.ModelViewSet):
    serializer_class = BookSerializer
    filterset_class = BookFilter
    ordering_fields = ["title", "created_at", "publication_year", "available_copies"]
    ordering = ["title", "id"]

    def get_queryset(self):
        return get_books_queryset()

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return [AllowAny()]
        return [IsLibrarianOrAdmin()]

    def create(self, request, *args, **kwargs):
        serializer = BookWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        book = services.create_book(**serializer.validated_data)
        annotated = get_books_queryset().get(pk=book.pk)
        return Response(BookSerializer(annotated).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = BookWriteSerializer(data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        update_kwargs: dict = {}
        for field in ("title", "category", "isbn", "publisher", "publication_year", "description"):
            if field in data:
                update_kwargs[field] = data[field]
        if "author_ids" in data or "author_names" in data:
            update_kwargs["author_ids"] = data.get("author_ids")
            update_kwargs["author_names"] = data.get("author_names")
        book = services.update_book(instance, **update_kwargs)
        annotated = get_books_queryset().get(pk=book.pk)
        return Response(BookSerializer(annotated).data)

    def destroy(self, request, *args, **kwargs):
        services.delete_book(self.get_object())
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(summary="List physical copies for a book", responses={200: BookCopySerializer(many=True)})
    @action(detail=True, methods=["get"], permission_classes=[IsLibrarianOrAdmin], url_path="copies")
    def copies(self, request, pk=None):
        book = self.get_object()
        qs = BookCopy.objects.select_related("book").filter(book=book)
        copy_status = request.query_params.get("status")
        if copy_status:
            qs = qs.filter(status=copy_status)
        return Response(BookCopySerializer(qs, many=True).data)


@extend_schema_view(
    create=extend_schema(request=BookCopyCreateSerializer, responses={201: BookCopySerializer}),
    update=extend_schema(request=BookCopyUpdateSerializer, responses={200: BookCopySerializer}),
    partial_update=extend_schema(request=BookCopyUpdateSerializer, responses={200: BookCopySerializer}),
)
class BookCopyViewSet(viewsets.ModelViewSet):
    serializer_class = BookCopySerializer
    permission_classes = [IsLibrarianOrAdmin]
    filterset_class = BookCopyFilter
    search_fields = ["barcode", "book__title", "book__isbn"]
    ordering_fields = ["barcode", "status", "condition", "created_at"]

    def get_queryset(self):
        return BookCopy.objects.select_related("book")

    def create(self, request, *args, **kwargs):
        serializer = BookCopyCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        copy = services.create_copy(**serializer.validated_data)
        copy = BookCopy.objects.select_related("book").get(pk=copy.pk)
        return Response(BookCopySerializer(copy).data, status=status.HTTP_201_CREATED)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop("partial", False)
        instance = self.get_object()
        serializer = BookCopyUpdateSerializer(data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        copy = services.update_copy(instance, **serializer.validated_data)
        copy = BookCopy.objects.select_related("book").get(pk=copy.pk)
        return Response(BookCopySerializer(copy).data)

    def destroy(self, request, *args, **kwargs):
        services.delete_copy(self.get_object())
        return Response(status=status.HTTP_204_NO_CONTENT)
