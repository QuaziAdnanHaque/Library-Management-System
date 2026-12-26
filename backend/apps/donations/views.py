from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import UserRole
from apps.core.permissions import IsLibrarianOrAdmin, IsMember
from apps.donations import services
from apps.donations.models import BookDonation
from apps.donations.serializers import (
    BookDonationCreateSerializer,
    BookDonationSerializer,
    DonationReceiveSerializer,
    DonationReviewSerializer,
)


def _donation_queryset():
    return BookDonation.objects.select_related(
        "donor",
        "category",
        "reviewed_by",
        "received_by",
        "resolved_book",
        "created_copy",
    )


class BookDonationViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = BookDonationSerializer
    filterset_fields = ["status", "donor"]
    ordering_fields = ["created_at", "status"]
    ordering = ["-created_at", "-id"]

    def get_queryset(self):
        qs = _donation_queryset()
        user = self.request.user
        if not user.is_authenticated:
            return qs.none()
        if user.role == UserRole.MEMBER:
            return qs.filter(donor=user)
        return qs

    def get_permissions(self):
        if self.action == "create":
            return [IsMember()]
        if self.action in ("approve", "reject", "receive"):
            return [IsLibrarianOrAdmin()]
        return [IsAuthenticated()]

    @extend_schema(
        summary="Submit a book donation proposal",
        request=BookDonationCreateSerializer,
        responses={201: BookDonationSerializer},
    )
    def create(self, request, *args, **kwargs):
        serializer = BookDonationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        donation = services.submit_donation(donor=request.user, **serializer.validated_data)
        return Response(
            BookDonationSerializer(_donation_queryset().get(pk=donation.pk)).data,
            status=status.HTTP_201_CREATED,
        )

    @extend_schema(summary="Approve a pending donation", request=DonationReviewSerializer, responses={200: BookDonationSerializer})
    @action(detail=True, methods=["post"], url_path="approve")
    def approve(self, request, pk=None):
        obj = self.get_object()
        serializer = DonationReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        donation = services.approve_donation(
            donation_id=obj.id,
            librarian=request.user,
            review_notes=serializer.validated_data["review_notes"],
        )
        return Response(BookDonationSerializer(_donation_queryset().get(pk=donation.pk)).data)

    @extend_schema(summary="Reject a pending donation", request=DonationReviewSerializer, responses={200: BookDonationSerializer})
    @action(detail=True, methods=["post"], url_path="reject")
    def reject(self, request, pk=None):
        obj = self.get_object()
        serializer = DonationReviewSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        donation = services.reject_donation(
            donation_id=obj.id,
            librarian=request.user,
            review_notes=serializer.validated_data["review_notes"],
        )
        return Response(BookDonationSerializer(_donation_queryset().get(pk=donation.pk)).data)

    @extend_schema(
        summary="Mark an approved donation received and add Book/BookCopy to catalog",
        request=DonationReceiveSerializer,
        responses={200: BookDonationSerializer},
    )
    @action(detail=True, methods=["post"], url_path="receive")
    def receive(self, request, pk=None):
        obj = self.get_object()
        serializer = DonationReceiveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        donation = services.receive_donation(
            donation_id=obj.id,
            librarian=request.user,
            **serializer.validated_data,
        )
        return Response(BookDonationSerializer(_donation_queryset().get(pk=donation.pk)).data)
