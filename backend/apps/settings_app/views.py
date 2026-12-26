from drf_spectacular.utils import extend_schema
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.settings_app.models import LibrarySettings
from apps.settings_app.serializers import PublicLibrarySettingsSerializer


class PublicLibrarySettingsView(APIView):
    """Read-only view exposing active library policy parameters to authenticated users."""

    permission_classes = [IsAuthenticated]

    @extend_schema(summary="Get library policy settings", responses={200: PublicLibrarySettingsSerializer})
    def get(self, request):
        config = LibrarySettings.load()
        return Response(PublicLibrarySettingsSerializer(config).data)
