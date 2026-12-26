from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import UserRole
from apps.core.permissions import IsMember
from apps.reservations import services
from apps.reservations.serializers import ReservationCreateSerializer, ReservationSerializer


class ReservationViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = ReservationSerializer
    filterset_fields = ["status", "book", "member"]
    ordering_fields = ["created_at", "hold_expires_at", "status"]
    ordering = ["created_at", "id"]

    def get_queryset(self):
        qs = services.get_reservations_queryset()
        user = self.request.user
        if not user.is_authenticated:
            return qs.none()
        if user.role == UserRole.MEMBER:
            return qs.filter(member=user)
        return qs

    def get_permissions(self):
        if self.action == "create":
            return [IsMember()]
        return [IsAuthenticated()]

    @extend_schema(
        summary="Join the first-come, first-served reservation queue for a book",
        request=ReservationCreateSerializer,
        responses={201: ReservationSerializer},
    )
    def create(self, request, *args, **kwargs):
        serializer = ReservationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        reservation = services.create_reservation(member=request.user, book=serializer.validated_data["book"])
        annotated = services.get_reservations_queryset().get(pk=reservation.pk)
        return Response(ReservationSerializer(annotated).data, status=status.HTTP_201_CREATED)

    @extend_schema(summary="Cancel a waiting or ready reservation", request=None, responses={200: ReservationSerializer})
    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request, pk=None):
        res_obj = self.get_object()
        reservation = services.cancel_reservation(reservation_id=res_obj.id, actor=request.user)
        annotated = services.get_reservations_queryset().get(pk=reservation.pk)
        return Response(ReservationSerializer(annotated).data)
