"""Who may see a candidate profile (enforced on the backend for every read)."""
from apps.jobs.models import Application
from apps.social.models import Connection

from .models import CandidateProfile


def are_connected(user_a_id: int, user_b_id: int) -> bool:
    return Connection.objects.filter(
        pair_key=Connection.make_pair_key(user_a_id, user_b_id), status=Connection.Status.ACCEPTED
    ).exists()


def company_has_application(company_user, profile: CandidateProfile) -> bool:
    return Application.objects.filter(job__company__user=company_user, candidate=profile).exists()


def can_view_profile(viewer, profile: CandidateProfile) -> bool:
    if not viewer.is_authenticated:
        return False
    if not profile.user.is_active and not viewer.is_platform_admin:
        return False
    if viewer.id == profile.user_id or viewer.is_platform_admin:
        return True
    if viewer.is_company:
        # Applying shares the profile with that company; opting into recommendations
        # shares it with recruiters (unless the profile is private).
        if company_has_application(viewer, profile):
            return True
        return profile.open_to_recommendations and profile.visibility != CandidateProfile.Visibility.PRIVATE
    if profile.visibility == CandidateProfile.Visibility.PUBLIC:
        return True
    if profile.visibility == CandidateProfile.Visibility.CONNECTIONS:
        return are_connected(viewer.id, profile.user_id)
    return False


def can_view_cv(viewer, profile: CandidateProfile) -> bool:
    if viewer.id == profile.user_id or viewer.is_platform_admin:
        return True
    return viewer.is_company and company_has_application(viewer, profile)
