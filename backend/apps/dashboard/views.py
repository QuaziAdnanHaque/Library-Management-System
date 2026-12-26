from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.permissions import IsLibrarianOrAdmin, IsMember
from apps.dashboard.selectors import get_librarian_dashboard, get_member_dashboard


class MemberDashboardView(APIView):
    permission_classes = [IsMember]

    @extend_schema(
        summary="Member dashboard summary (loans, due dates, fines, reservations, donations)",
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        return Response(get_member_dashboard(request.user))


class LibrarianDashboardView(APIView):
    permission_classes = [IsLibrarianOrAdmin]

    @extend_schema(
        summary="Librarian dashboard KPIs and actionable queues",
        responses={200: OpenApiTypes.OBJECT},
    )
    def get(self, request):
        return Response(get_librarian_dashboard())
