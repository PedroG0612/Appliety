from django.urls import include, path
from rest_framework.routers import DefaultRouter

from apps.accounts import views as auth
from apps.companies import views as companies
from apps.jobs import views as jobs
from apps.matching import views as matching
from apps.messaging import views as messaging
from apps.moderation import views as mod
from apps.notifications import views as notifications
from apps.profiles import views as profiles
from apps.social import views as social

router = DefaultRouter(trailing_slash=True)
router.register("profiles/me/experiences", profiles.ExperienceViewSet, basename="experience")
router.register("profiles/me/educations", profiles.EducationViewSet, basename="education")
router.register("profiles/me/certifications", profiles.CertificationViewSet, basename="certification")
router.register("profiles/me/languages", profiles.LanguageViewSet, basename="language")

api = [
    # auth
    path("auth/csrf/", auth.csrf),
    path("auth/register/candidate/", auth.register_candidate),
    path("auth/register/company/", auth.register_company),
    path("auth/login/", auth.login_view),
    path("auth/logout/", auth.logout_view),
    path("auth/me/", auth.me),
    path("auth/confirm-email/", auth.confirm_email),
    path("auth/resend-confirmation/", auth.resend_confirmation),
    path("auth/password-reset/", auth.password_reset),
    path("auth/password-reset/confirm/", auth.password_reset_confirm),
    path("auth/change-password/", auth.change_password),
    path("auth/delete-account/", auth.delete_account),
    # LinkedIn (share feed posts)
    path("linkedin/", auth.linkedin_status),
    path("linkedin/connect/", auth.linkedin_connect),
    path("linkedin/disconnect/", auth.linkedin_disconnect),
    path("linkedin/callback/", auth.linkedin_callback),
    # candidate profiles
    path("profiles/me/", profiles.my_profile),
    path("profiles/me/skills/", profiles.replace_skills),
    path("profiles/me/image/<str:kind>/", profiles.profile_image),
    path("profiles/me/cv/", profiles.profile_cv),
    path("profiles/search/", profiles.CandidateSearchView.as_view()),
    path("profiles/<int:pk>/", profiles.profile_detail),
    path("profiles/<int:pk>/cv-url/", profiles.profile_cv_url),
    # companies + verification
    path("companies/me/", companies.my_company),
    path("companies/me/image/<str:kind>/", companies.company_image),
    path("companies/me/verification/", companies.my_verification),
    path("companies/me/verification/retry/", companies.retry_verification),
    path("companies/me/verification/documents/", companies.upload_verification_document),
    path("companies/cnpj-lookup/", companies.cnpj_lookup),
    path("companies/<int:pk>/", companies.company_detail),
    path("verification-documents/<int:pk>/url/", companies.verification_document_url),
    # jobs + applications
    path("jobs/", jobs.JobSearchView.as_view()),
    path("jobs/featured/", jobs.featured_jobs),
    path("jobs/saved/", jobs.SavedJobsView.as_view()),
    path("jobs/<int:pk>/", jobs.job_detail),
    path("jobs/<int:pk>/save/", jobs.save_job),
    path("jobs/<int:pk>/apply/", jobs.apply_to_job),
    path("applications/", jobs.MyApplicationsView.as_view()),
    path("applications/<int:pk>/withdraw/", jobs.withdraw_application),
    # recruiter dashboard
    path("recruiter/stats/", jobs.recruiter_stats),
    path("recruiter/jobs/", jobs.recruiter_jobs),
    path("recruiter/jobs/<int:pk>/", jobs.recruiter_job_detail),
    path("recruiter/jobs/<int:pk>/<str:action>/", jobs.recruiter_job_action),
    path("recruiter/applications/", jobs.RecruiterApplicationsView.as_view()),
    path("recruiter/applications/<int:pk>/", jobs.recruiter_application_detail),
    # matching
    path("recommendations/jobs/", matching.job_recommendations),
    path("recommendations/jobs/<int:job_id>/candidates/", matching.candidate_recommendations),
    path("matching/info/", matching.matching_info),
    # social
    path("feed/", social.FeedView.as_view()),
    path("posts/", social.create_post),
    path("posts/<int:pk>/", social.post_detail),
    path("posts/<int:pk>/view/", social.post_single),
    path("posts/<int:pk>/like/", social.like_post),
    path("posts/<int:pk>/comments/", social.post_comments),
    path("comments/<int:pk>/", social.comment_detail),
    path("connections/", social.connections_list),
    path("connections/suggestions/", social.connection_suggestions),
    path("connections/request/", social.request_connection),
    path("connections/status/<int:user_id>/", social.connection_status),
    path("connections/<int:pk>/<str:action>/", social.connection_action),
    # messaging
    path("conversations/", messaging.conversations),
    path("conversations/can-message/<int:user_id>/", messaging.can_message),
    path("conversations/<int:pk>/", messaging.conversation_detail),
    path("conversations/<int:pk>/messages/", messaging.conversation_messages),
    path("conversations/<int:pk>/read/", messaging.conversation_read),
    # notifications
    path("notifications/", notifications.NotificationListView.as_view()),
    path("notifications/unread-count/", notifications.unread_count),
    path("notifications/read-all/", notifications.mark_all_read),
    path("notifications/preferences/", notifications.preferences),
    path("notifications/<int:pk>/read/", notifications.mark_read),
    # reports + admin
    path("reports/", mod.create_report),
    path("admin/stats/", mod.stats),
    path("admin/users/", mod.AdminUsersView.as_view()),
    path("admin/users/<int:pk>/<str:action>/", mod.user_action),
    path("admin/verifications/", mod.verifications),
    path("admin/verifications/<int:pk>/", mod.verification_detail),
    path("admin/verifications/<int:pk>/decide/", mod.verification_decide),
    path("admin/jobs/", mod.admin_jobs),
    path("admin/jobs/<int:pk>/<str:action>/", mod.admin_job_action),
    path("admin/applications/", mod.admin_applications),
    path("admin/reports/", mod.reports),
    path("admin/reports/<int:pk>/resolve/", mod.resolve_report),
    path("admin/activity/", mod.activity),
    path("admin/matching/", mod.matching_config),
    path("admin/export/<str:dataset>.<str:fmt>", mod.export),
    path("", include(router.urls)),
]

urlpatterns = [path("api/", include(api))]
