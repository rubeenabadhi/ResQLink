from django.urls import path
from .views import (
    RegisterCitizenView,
    RegisterVolunteerView,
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
    # Citizen Registration
    path('register/', RegisterCitizenView.as_view(), name='register'),
    path('register/citizen/', RegisterCitizenView.as_view(), name='register-citizen'),

    # Volunteer Registration (Tier 02 - Active Ops)
    path('register/volunteer/', RegisterVolunteerView.as_view(), name='register-volunteer'),

    # Universal Login & Token Refresh
    path('login/', LoginView.as_view(), name='login'),
    path('token/', LoginView.as_view(), name='token_obtain_pair'),
    path('token/refresh/', RefreshTokenView.as_view(), name='token_refresh'),

    # Authenticated User Profile (Citizen / Volunteer / Admin)
    path('profile/', UserProfileView.as_view(), name='profile'),
    path('logout/', LogoutView.as_view(), name='logout'),

    # Superuser / Admin Endpoints
    path('admin/volunteers/', AdminVolunteerListView.as_view(), name='admin-volunteers-list'),
    path('admin/volunteers/<uuid:pk>/verify/', AdminVerifyVolunteerView.as_view(), name='admin-verify-volunteer'),
    path('admin/stats/', AdminDashboardStatsView.as_view(), name='admin-stats'),
]
