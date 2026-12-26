from django.urls import path

from apps.settings_app.views import PublicLibrarySettingsView

urlpatterns = [
    path("public/", PublicLibrarySettingsView.as_view(), name="public-settings"),
]
