from django.urls import path

from apps.dashboard.views import LibrarianDashboardView, MemberDashboardView

urlpatterns = [
    path("member/", MemberDashboardView.as_view(), name="dashboard-member"),
    path("librarian/", LibrarianDashboardView.as_view(), name="dashboard-librarian"),
]
