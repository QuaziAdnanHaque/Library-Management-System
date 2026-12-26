from rest_framework.routers import DefaultRouter

from apps.catalog.views import AuthorViewSet, BookCopyViewSet, BookViewSet, CategoryViewSet

router = DefaultRouter()
router.register("categories", CategoryViewSet, basename="category")
router.register("authors", AuthorViewSet, basename="author")
router.register("books", BookViewSet, basename="book")
router.register("copies", BookCopyViewSet, basename="copy")

urlpatterns = router.urls
