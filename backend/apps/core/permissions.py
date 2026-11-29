from rest_framework.permissions import BasePermission


class IsCandidate(BasePermission):
    message = "Disponível apenas para candidatos."

    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.is_candidate)


class IsCompany(BasePermission):
    message = "Disponível apenas para empresas."

    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.is_company)


class IsPlatformAdmin(BasePermission):
    message = "Disponível apenas para administradores."

    def has_permission(self, request, view):
        return bool(request.user.is_authenticated and request.user.is_platform_admin)
