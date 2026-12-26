from rest_framework.permissions import BasePermission


class IsMember(BasePermission):
    message = "Only library members can perform this action."

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and user.role == "member")


class IsLibrarian(BasePermission):
    message = "Only librarians can perform this action."

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and user.role == "librarian")


class IsAdmin(BasePermission):
    message = "Only administrators can perform this action."

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and user.role == "admin")


class IsLibrarianOrAdmin(BasePermission):
    message = "Only librarians or administrators can perform this action."

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and user.role in {"librarian", "admin"})


class IsOwnerOrLibrarian(BasePermission):
    """Object-level permission allowing owning member or librarian/admin."""

    owner_field = "member_id"

    def has_object_permission(self, request, view, obj) -> bool:
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.role in {"librarian", "admin"}:
            return True
        field = getattr(view, "owner_field", self.owner_field)
        return getattr(obj, field, None) == user.id
