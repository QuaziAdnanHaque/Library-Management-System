from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import UserRole
from apps.circulation import services
from apps.circulation.filters import FineFilter, LoanFilter
from apps.circulation.models import Fine, FineStatus, Loan
from apps.circulation.serializers import (
    BorrowingStatusSerializer,
    EarlyReturnRequestSerializer,
    FineActionSerializer,
    FineSerializer,
    LoanIssueSerializer,
    LoanRejectSerializer,
    LoanRequestSerializer,
    LoanReturnResponseSerializer,
    LoanReturnSerializer,
    LoanSerializer,
)
from apps.core.permissions import IsLibrarianOrAdmin, IsMember


def _loan_queryset():
    return Loan.objects.select_related(
        "book",
        "book__category",
        "copy",
        "member",
        "issued_by",
        "received_by",
    ).prefetch_related("book__authors", "fines")


def _fine_queryset():
    return Fine.objects.select_related(
        "loan",
        "loan__book",
        "loan__copy",
        "member",
        "resolved_by",
    )


class LoanViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = LoanSerializer
    filterset_class = LoanFilter
    ordering_fields = ["requested_at", "issued_at", "due_date", "returned_at", "early_return_requested_at"]
    ordering = ["-requested_at", "-id"]

    def get_queryset(self):
        qs = _loan_queryset()
        user = self.request.user
        if not user.is_authenticated:
            return qs.none()
        if user.role == UserRole.MEMBER:
            return qs.filter(member=user)
        return qs

    def get_permissions(self):
        if self.action == "create":
            return [IsMember()]
        if self.action in ("issue", "reject", "return_copy"):
            return [IsLibrarianOrAdmin()]
        if self.action == "my_status":
            return [IsMember()]
        if self.action in ("request_early_return", "cancel_early_return"):
            return [IsMember()]
        return [IsAuthenticated()]

    @extend_schema(summary="Request to borrow a book", request=LoanRequestSerializer, responses={201: LoanSerializer})
    def create(self, request, *args, **kwargs):
        serializer = LoanRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        loan = services.request_loan(member=request.user, book=serializer.validated_data["book"])
        return Response(LoanSerializer(_loan_queryset().get(pk=loan.pk)).data, status=status.HTTP_201_CREATED)

    @extend_schema(summary="Current member borrowing eligibility summary", responses={200: BorrowingStatusSerializer})
    @action(detail=False, methods=["get"], url_path="my-status")
    def my_status(self, request):
        data = services.get_member_borrowing_status(request.user)
        return Response(BorrowingStatusSerializer(data).data)

    @extend_schema(summary="Issue a specific physical copy", request=LoanIssueSerializer, responses={200: LoanSerializer})
    @action(detail=True, methods=["post"], url_path="issue")
    def issue(self, request, pk=None):
        loan_obj = self.get_object()
        serializer = LoanIssueSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        loan = services.issue_loan(
            loan_id=loan_obj.id,
            librarian=request.user,
            copy_id=serializer.validated_data["copy_id"],
            barcode=serializer.validated_data["barcode"],
        )
        return Response(LoanSerializer(_loan_queryset().get(pk=loan.pk)).data)

    @extend_schema(summary="Reject a pending loan request", request=LoanRejectSerializer, responses={200: LoanSerializer})
    @action(detail=True, methods=["post"], url_path="reject")
    def reject(self, request, pk=None):
        loan_obj = self.get_object()
        serializer = LoanRejectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        loan = services.reject_loan(
            loan_id=loan_obj.id,
            librarian=request.user,
            reason=serializer.validated_data["reason"],
        )
        return Response(LoanSerializer(_loan_queryset().get(pk=loan.pk)).data)

    @extend_schema(summary="Cancel a pending loan request", request=None, responses={200: LoanSerializer})
    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request, pk=None):
        loan_obj = self.get_object()
        loan = services.cancel_loan(loan_id=loan_obj.id, actor=request.user)
        return Response(LoanSerializer(_loan_queryset().get(pk=loan.pk)).data)

    @extend_schema(summary="Renew an active loan", request=None, responses={200: LoanSerializer})
    @action(detail=True, methods=["post"], url_path="renew")
    def renew(self, request, pk=None):
        loan_obj = self.get_object()
        loan = services.renew_loan(loan_id=loan_obj.id, actor=request.user)
        return Response(LoanSerializer(_loan_queryset().get(pk=loan.pk)).data)

    @extend_schema(
        summary="Request an early return at the front desk",
        request=EarlyReturnRequestSerializer,
        responses={200: LoanSerializer},
    )
    @action(detail=True, methods=["post"], url_path="request-early-return")
    def request_early_return(self, request, pk=None):
        loan_obj = self.get_object()
        serializer = EarlyReturnRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        loan = services.request_early_return(
            loan_id=loan_obj.id,
            actor=request.user,
            note=serializer.validated_data["note"],
        )
        return Response(LoanSerializer(_loan_queryset().get(pk=loan.pk)).data)

    @extend_schema(summary="Cancel an early return request", request=None, responses={200: LoanSerializer})
    @action(detail=True, methods=["post"], url_path="cancel-early-return")
    def cancel_early_return(self, request, pk=None):
        loan_obj = self.get_object()
        loan = services.cancel_early_return(loan_id=loan_obj.id, actor=request.user)
        return Response(LoanSerializer(_loan_queryset().get(pk=loan.pk)).data)

    @extend_schema(
        summary="Process a book return and calculate late fine if overdue",
        request=LoanReturnSerializer,
        responses={200: LoanReturnResponseSerializer},
    )
    @action(detail=True, methods=["post"], url_path="return", url_name="return")
    def return_copy(self, request, pk=None):
        loan_obj = self.get_object()
        serializer = LoanReturnSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        loan, fine = services.return_loan(
            loan_id=loan_obj.id,
            librarian=request.user,
            condition=serializer.validated_data["condition"],
            mark_lost=serializer.validated_data["mark_lost"],
            notes=serializer.validated_data["notes"],
        )
        loan_data = LoanSerializer(_loan_queryset().get(pk=loan.pk)).data
        fine_data = FineSerializer(_fine_queryset().get(pk=fine.pk)).data if fine else None
        return Response({"loan": loan_data, "fine": fine_data})


class FineViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = FineSerializer
    filterset_class = FineFilter
    ordering_fields = ["created_at", "amount", "status"]
    ordering = ["-created_at", "-id"]

    def get_queryset(self):
        qs = _fine_queryset()
        user = self.request.user
        if not user.is_authenticated:
            return qs.none()
        if user.role == UserRole.MEMBER:
            return qs.filter(member=user)
        return qs

    def get_permissions(self):
        if self.action in ("pay", "waive"):
            return [IsLibrarianOrAdmin()]
        return [IsAuthenticated()]

    @extend_schema(summary="Mark an unpaid fine as paid", request=FineActionSerializer, responses={200: FineSerializer})
    @action(detail=True, methods=["post"], url_path="pay")
    def pay(self, request, pk=None):
        fine_obj = self.get_object()
        serializer = FineActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        fine = services.resolve_fine(
            fine_id=fine_obj.id,
            librarian=request.user,
            target_status=FineStatus.PAID,
            notes=serializer.validated_data["notes"],
        )
        return Response(FineSerializer(_fine_queryset().get(pk=fine.pk)).data)

    @extend_schema(summary="Waive an unpaid fine", request=FineActionSerializer, responses={200: FineSerializer})
    @action(detail=True, methods=["post"], url_path="waive")
    def waive(self, request, pk=None):
        fine_obj = self.get_object()
        serializer = FineActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        fine = services.resolve_fine(
            fine_id=fine_obj.id,
            librarian=request.user,
            target_status=FineStatus.WAIVED,
            notes=serializer.validated_data["notes"],
        )
        return Response(FineSerializer(_fine_queryset().get(pk=fine.pk)).data)
