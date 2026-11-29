from rest_framework.permissions import BasePermission
from .models import UserRole


class IsCitizen(BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == UserRole.CITIZEN)


class IsVolunteer(BasePermission):
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == UserRole.VOLUNTEER)


class IsAdminRole(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user and request.user.is_authenticated and (
                request.user.role == UserRole.ADMIN or request.user.is_staff or request.user.is_superuser
            )
        )


class IsAdminOrVolunteer(BasePermission):
    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False
        return bool(
            request.user.role in (UserRole.ADMIN, UserRole.VOLUNTEER) or
            request.user.is_staff or
            request.user.is_superuser
        )
