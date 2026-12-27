from django.urls import path
from rest_framework.routers import DefaultRouter

from apps.accounts.views import (
    LibrarianApplicationViewSet,
    LoginView,
    LogoutView,
    MeView,
    RefreshView,
    RegisterLibrarianView,
    RegisterView,
)

router = DefaultRouter()
router.register("librarian-applications", LibrarianApplicationViewSet, basename="librarian-application")

urlpatterns = [
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("register-librarian/", RegisterLibrarianView.as_view(), name="auth-register-librarian"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("refresh/", RefreshView.as_view(), name="auth-refresh"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("me/", MeView.as_view(), name="auth-me"),
] + router.urls
