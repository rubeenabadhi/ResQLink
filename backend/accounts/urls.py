from django.urls import path
from .views import (
    RegisterCitizenView,
    RegisterVolunteerView,
    VerifyEmailOTPView,
    ResendOTPView,
    ForgotPasswordView,
    ResetPasswordView,
    LoginView,
    RefreshTokenView,
    UserProfileView,
    LogoutView,
    AdminVolunteerListView,
    AdminVerifyVolunteerView,
    AdminDashboardStatsView,
)

app_name = 'accounts'

urlpatterns = [
    # Registration
    path('register/', RegisterCitizenView.as_view(), name='register'),
    path('register/citizen/', RegisterCitizenView.as_view(), name='register-citizen'),
    path('register/volunteer/', RegisterVolunteerView.as_view(), name='register-volunteer'),

    # Email OTP Verification & Password Reset
    path('verify-email-otp/', VerifyEmailOTPView.as_view(), name='verify-email-otp'),
    path('resend-otp/', ResendOTPView.as_view(), name='resend-otp'),
    path('forgot-password/', ForgotPasswordView.as_view(), name='forgot-password'),
    path('reset-password/', ResetPasswordView.as_view(), name='reset-password'),

    # Universal Login & Token Refresh
    path('login/', LoginView.as_view(), name='login'),
    path('token/', LoginView.as_view(), name='token_obtain_pair'),
    path('token/refresh/', RefreshTokenView.as_view(), name='token_refresh'),

    # User Profile
    path('profile/', UserProfileView.as_view(), name='profile'),
    path('logout/', LogoutView.as_view(), name='logout'),

    # Admin Endpoints
    path('admin/volunteers/', AdminVolunteerListView.as_view(), name='admin-volunteers-list'),
    path('admin/volunteers/<uuid:pk>/verify/', AdminVerifyVolunteerView.as_view(), name='admin-verify-volunteer'),
    path('admin/stats/', AdminDashboardStatsView.as_view(), name='admin-stats'),
]
