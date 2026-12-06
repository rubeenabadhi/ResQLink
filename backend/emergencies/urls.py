from django.urls import path
from .views import (
    CitizenReportEmergencyView,
    GuestReportEmergencyView,
    CitizenEmergencyHistoryView,
    CitizenEmergencyDetailView,
    GuestTrackEmergencyView,
    EmergencyMetadataView,
    AiAssistView,
    EmergencyMediaUploadView,
)

app_name = 'emergencies'

urlpatterns = [
    path('report/', CitizenReportEmergencyView.as_view(), name='citizen-report'),
    path('guest-report/', GuestReportEmergencyView.as_view(), name='guest-report'),
    path('history/', CitizenEmergencyHistoryView.as_view(), name='citizen-history'),
    path('detail/<uuid:pk>/', CitizenEmergencyDetailView.as_view(), name='citizen-detail'),
    path('track/', GuestTrackEmergencyView.as_view(), name='guest-track'),
    path('meta/', EmergencyMetadataView.as_view(), name='metadata'),
    path('ai-assist/', AiAssistView.as_view(), name='ai-assist'),
    path('media/', EmergencyMediaUploadView.as_view(), name='media-upload'),
]