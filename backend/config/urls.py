from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView

from apps.core.views import HealthCheckView

admin.site.site_header = "Library Management System Admin"
admin.site.site_title = "LMS Admin"
admin.site.index_title = "Administration"

api_v1_patterns = [
    path("health/", HealthCheckView.as_view(), name="health-check"),
    path("auth/", include("apps.accounts.urls")),
    path("settings/", include("apps.settings_app.urls")),
    path("", include("apps.catalog.urls")),
    path("", include("apps.circulation.urls")),
    path("", include("apps.reservations.urls")),
    path("", include("apps.donations.urls")),
    path("dashboard/", include("apps.dashboard.urls")),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include((api_v1_patterns, "api-v1"), namespace="v1")),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("api/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
]
