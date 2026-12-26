from django.contrib import admin, messages
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from apps.accounts.models import (
    LibrarianApplication,
    LibrarianApplicationStatus,
    User,
    UserRole,
    generate_membership_number,
)
from apps.accounts.services import approve_librarian_application, reject_librarian_application
from apps.core.exceptions import DomainError


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("email", "first_name", "last_name", "role", "membership_number", "is_active", "is_staff", "date_joined")
    list_filter = ("role", "is_active", "is_staff")
    search_fields = ("email", "first_name", "last_name", "membership_number")
    ordering = ("-date_joined",)

    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Personal info", {"fields": ("first_name", "last_name", "phone", "membership_number")}),
        ("Role & permissions", {"fields": ("role", "is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("Important dates", {"fields": ("last_login", "date_joined")}),
    )

    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": ("email", "first_name", "last_name", "role", "phone", "password1", "password2", "is_active"),
            },
        ),
    )

    readonly_fields = ("last_login", "date_joined")

    def save_model(self, request, obj: User, form, change: bool) -> None:
        if obj.role == UserRole.MEMBER and not obj.membership_number:
            obj.membership_number = generate_membership_number()
        if obj.role == UserRole.ADMIN:
            obj.is_staff = True
        elif not obj.is_superuser:
            obj.is_staff = False
        super().save_model(request, obj, form, change)


@admin.register(LibrarianApplication)
class LibrarianApplicationAdmin(admin.ModelAdmin):
    list_display = ("email", "first_name", "last_name", "status", "created_at", "reviewed_by", "reviewed_at")
    list_filter = ("status",)
    search_fields = ("email", "first_name", "last_name")
    exclude = ("password_hash",)
    readonly_fields = ("email", "first_name", "last_name", "phone", "reason", "status", "reviewed_by", "reviewed_at", "created_user", "created_at")
    actions = ("approve_selected", "reject_selected")

    def has_add_permission(self, request) -> bool:
        return False

    @admin.action(description="Approve selected pending librarian applications")
    def approve_selected(self, request, queryset):
        approved = 0
        for app in queryset.filter(status=LibrarianApplicationStatus.PENDING):
            try:
                approve_librarian_application(application_id=app.id, admin_user=request.user)
                approved += 1
            except DomainError as exc:
                self.message_user(request, f"{app.email}: {exc.message}", level=messages.ERROR)
        if approved:
            self.message_user(request, f"Approved {approved} librarian application(s).", level=messages.SUCCESS)

    @admin.action(description="Reject selected pending librarian applications")
    def reject_selected(self, request, queryset):
        rejected = 0
        for app in queryset.filter(status=LibrarianApplicationStatus.PENDING):
            try:
                reject_librarian_application(application_id=app.id, admin_user=request.user)
                rejected += 1
            except DomainError as exc:
                self.message_user(request, f"{app.email}: {exc.message}", level=messages.ERROR)
        if rejected:
            self.message_user(request, f"Rejected {rejected} librarian application(s).", level=messages.SUCCESS)
