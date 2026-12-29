from django.urls import path
from .views import (
    RegisterCitizenView,
    RegisterVolunteerView,
    VerifyEmailOTPView,
    ResendOTPView,
    ForgotPasswordView,
    ResetPasswordView,
    GoogleAuthView,
    LoginView,
    RefreshTokenView,
    UserProfileView,
    AvatarView,
    ChangePasswordView,
    DeleteAccountView,
    LogoutView,
    AdminVolunteerListView,
    AdminVerifyVolunteerView,
    AdminRejectVolunteerView,
    AdminDashboardStatsView,
)
from .admin_api import (
    AdminLoginView,
    AdminDashboardView,
    AdminUserListView,
    AdminUserDetailView,
    AdminUserAssignmentsView,
    AdminBlockUserView,
    AdminUnblockUserView,
)

app_name = "accounts"

urlpatterns = [
    # Registration
    path("register/", RegisterCitizenView.as_view(), name="register"),
    path("register/citizen/", RegisterCitizenView.as_view(), name="register-citizen"),
    path("register/volunteer/", RegisterVolunteerView.as_view(), name="register-volunteer"),
    # Email OTP Verification & Password Reset
    path("verify-email-otp/", VerifyEmailOTPView.as_view(), name="verify-email-otp"),
    path("resend-otp/", ResendOTPView.as_view(), name="resend-otp"),
    path("forgot-password/", ForgotPasswordView.as_view(), name="forgot-password"),
    path("reset-password/", ResetPasswordView.as_view(), name="reset-password"),
    # Universal Login & Token Refresh
    path("google/", GoogleAuthView.as_view(), name="google-auth"),
    path("login/", LoginView.as_view(), name="login"),
    path("token/", LoginView.as_view(), name="token_obtain_pair"),
    path("token/refresh/", RefreshTokenView.as_view(), name="token_refresh"),
    # User Profile
    path("profile/", UserProfileView.as_view(), name="profile"),
    path("profile/avatar/", AvatarView.as_view(), name="profile-avatar"),
    path("change-password/", ChangePasswordView.as_view(), name="change-password"),
    path("delete-account/", DeleteAccountView.as_view(), name="delete-account"),
    path("logout/", LogoutView.as_view(), name="logout"),
    # Admin Endpoints
    path("admin/volunteers/", AdminVolunteerListView.as_view(), name="admin-volunteers-list"),
    path("admin/volunteers/<uuid:pk>/verify/", AdminVerifyVolunteerView.as_view(), name="admin-verify-volunteer"),
    path("admin/volunteers/<uuid:pk>/reject/", AdminRejectVolunteerView.as_view(), name="admin-reject-volunteer"),
    path("admin/stats/", AdminDashboardStatsView.as_view(), name="admin-stats"),
    path("admin/login/", AdminLoginView.as_view(), name="admin-login"),
    path("admin/dashboard/", AdminDashboardView.as_view(), name="admin-dashboard"),
    path("admin/users/", AdminUserListView.as_view(), name="admin-users"),
    path("admin/users/<uuid:pk>/", AdminUserDetailView.as_view(), name="admin-user-detail"),
    path("admin/users/<uuid:pk>/assignments/", AdminUserAssignmentsView.as_view(), name="admin-user-assignments"),
    path("admin/users/<uuid:pk>/block/", AdminBlockUserView.as_view(), name="admin-user-block"),
    path("admin/users/<uuid:pk>/unblock/", AdminUnblockUserView.as_view(), name="admin-user-unblock"),
]
