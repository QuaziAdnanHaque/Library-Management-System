from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from apps.accounts.models import LibrarianApplication
from apps.accounts.serializers import (
    CustomTokenObtainPairSerializer,
    LibrarianApplicationCreateSerializer,
    LibrarianApplicationReviewSerializer,
    LibrarianApplicationSerializer,
    LogoutSerializer,
    MessageResponseSerializer,
    RegisterResponseSerializer,
    RegisterSerializer,
    UserSerializer,
)
from apps.accounts.services import (
    approve_librarian_application,
    logout_refresh_token,
    register_librarian,
    register_member,
    reject_librarian_application,
    submit_librarian_application,
)
from apps.core.permissions import IsAdmin


class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"

    @extend_schema(
        summary="Register a new member account",
        request=RegisterSerializer,
        responses={201: RegisterResponseSerializer},
    )
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, tokens = register_member(**serializer.validated_data)
        return Response(
            {
                "access": tokens["access"],
                "refresh": tokens["refresh"],
                "user": UserSerializer(user).data,
            },
            status=status.HTTP_201_CREATED,
        )


class RegisterLibrarianView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"

    @extend_schema(
        summary="Register a new librarian account immediately",
        request=RegisterSerializer,
        responses={201: RegisterResponseSerializer},
    )
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user, tokens = register_librarian(**serializer.validated_data)
        return Response(
            {
                "access": tokens["access"],
                "refresh": tokens["refresh"],
                "user": UserSerializer(user).data,
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(TokenObtainPairView):
    permission_classes = [AllowAny]
    authentication_classes = []
    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"


class RefreshView(TokenRefreshView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "refresh"


class LogoutView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(
        summary="Logout and blacklist refresh token",
        request=LogoutSerializer,
        responses={200: MessageResponseSerializer},
    )
    def post(self, request):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        logout_refresh_token(serializer.validated_data["refresh"])
        return Response({"detail": "Logged out successfully."}, status=status.HTTP_200_OK)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(summary="Get current user profile", responses={200: UserSerializer})
    def get(self, request):
        return Response(UserSerializer(request.user).data)


class LibrarianApplicationViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = LibrarianApplicationSerializer
    filterset_fields = ["status"]
    ordering_fields = ["created_at", "status"]
    ordering = ["-created_at", "-id"]

    def get_queryset(self):
        return LibrarianApplication.objects.select_related("reviewed_by", "created_user")

    def get_permissions(self):
        if self.action == "create":
            return [AllowAny()]
        return [IsAdmin()]

    def get_authenticators(self):
        if self.request and self.request.method == "POST" and self.request.path.endswith("/librarian-applications/"):
            return []
        return super().get_authenticators()

    def get_throttles(self):
        if self.action == "create":
            self.throttle_scope = "register"
            return [ScopedRateThrottle()]
        return super().get_throttles()

    @extend_schema(
        summary="Apply for a librarian account (requires admin approval)",
        request=LibrarianApplicationCreateSerializer,
        responses={201: LibrarianApplicationSerializer},
    )
    def create(self, request, *args, **kwargs):
        serializer = LibrarianApplicationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        app = submit_librarian_application(**serializer.validated_data)
        return Response(
            LibrarianApplicationSerializer(app).data,
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(
        summary="Approve a pending librarian application",
        request=LibrarianApplicationReviewSerializer,
        responses={200: LibrarianApplicationSerializer},
    )
    @action(detail=True, methods=["post"], url_path="approve")
    def approve(self, request, pk=None):
        obj = self.get_object()
        serializer = LibrarianApplicationReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        app = approve_librarian_application(
            application_id=obj.id,
            admin_user=request.user,
            review_notes=serializer.validated_data["review_notes"],
        )
        return Response(LibrarianApplicationSerializer(self.get_queryset().get(pk=app.pk)).data)

    @extend_schema(
        summary="Reject a pending librarian application",
        request=LibrarianApplicationReviewSerializer,
        responses={200: LibrarianApplicationSerializer},
    )
    @action(detail=True, methods=["post"], url_path="reject")
    def reject(self, request, pk=None):
        obj = self.get_object()
        serializer = LibrarianApplicationReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        app = reject_librarian_application(
            application_id=obj.id,
            admin_user=request.user,
            review_notes=serializer.validated_data["review_notes"],
        )
        return Response(LibrarianApplicationSerializer(self.get_queryset().get(pk=app.pk)).data)
