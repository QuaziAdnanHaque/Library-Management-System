from django.contrib import admin

from apps.catalog.models import Author, Book, BookCopy, Category


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "slug")
    prepopulated_fields = {"slug": ("name",)}
    search_fields = ("name",)


@admin.register(Author)
class AuthorAdmin(admin.ModelAdmin):
    list_display = ("name",)
    search_fields = ("name",)


class BookCopyInline(admin.TabularInline):
    model = BookCopy
    extra = 0
    fields = ("barcode", "condition", "status", "acquisition_source", "notes")


@admin.register(Book)
class BookAdmin(admin.ModelAdmin):
    list_display = ("title", "isbn", "category", "publication_year", "created_at")
    list_filter = ("category",)
    search_fields = ("title", "isbn", "authors__name")
    filter_horizontal = ("authors",)
    inlines = [BookCopyInline]


@admin.register(BookCopy)
class BookCopyAdmin(admin.ModelAdmin):
    list_display = ("barcode", "book", "condition", "status", "acquisition_source")
    list_filter = ("status", "condition", "acquisition_source")
    search_fields = ("barcode", "book__title", "book__isbn")
