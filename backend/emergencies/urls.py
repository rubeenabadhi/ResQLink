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
    EmergencyMediaListView,
    EmergencyMediaView,
    PublicGalleryView,
    AdminGalleryDeleteView,
    AdminGalleryListView,
    AdminGalleryItemView,
    AvailableEmergenciesView,
    AvailableEmergencyDetailView,
    VolunteerOfferCreateView,
    MyVolunteerOffersView,
    CallRoomView,
    CallRingCreateView,
    IncomingCallsView,
    CallRingDismissView,
    CallRingEndView,
)
from .lifecycle_api import (
    VolunteerProgressView,
    AdminSetStatusView,
    CitizenEditEmergencyView,
    CitizenCancelEmergencyView,
    GuestCancelEmergencyView,
    CitizenDeleteEmergencyView,
    EmergencyFeedbackView,
)
from .chat_api import EmergencyMessagesView, EmergencyMessagesReadView
from .notifications_api import (
    NotificationListView,
    NotificationUnreadCountView,
    NotificationMarkReadView,
    NotificationMarkAllReadView,
)
from .admin_api import (
    AdminEmergencyListView,
    AdminEmergencyDetailView,
    AdminEmergencyOffersView,
    AdminConfirmOfferView,
    AdminDeclineOfferView,
    AdminAvailableVolunteersView,
    AdminAddTeamMemberView,
    AdminRemoveTeamMemberView,
    AdminAssignmentsView,
    AdminFeedbackListView,
    AdminLiveMonitoringView,
)

app_name = "emergencies"

urlpatterns = [
    path("report/", CitizenReportEmergencyView.as_view(), name="citizen-report"),
    path("guest-report/", GuestReportEmergencyView.as_view(), name="guest-report"),
    path("history/", CitizenEmergencyHistoryView.as_view(), name="citizen-history"),
    path("detail/<uuid:pk>/", CitizenEmergencyDetailView.as_view(), name="citizen-detail"),
    path("track/", GuestTrackEmergencyView.as_view(), name="guest-track"),
    path("meta/", EmergencyMetadataView.as_view(), name="metadata"),
    path("ai-assist/", AiAssistView.as_view(), name="ai-assist"),
    path("media/", EmergencyMediaUploadView.as_view(), name="media-upload"),
    path("gallery/", PublicGalleryView.as_view(), name="public-gallery"),
    path("gallery/<uuid:media_id>/", AdminGalleryDeleteView.as_view(), name="admin-gallery-delete"),
    path("admin/gallery/", AdminGalleryListView.as_view(), name="admin-gallery-list"),
    path("admin/gallery/<uuid:media_id>/", AdminGalleryItemView.as_view(), name="admin-gallery-item"),
    path("<uuid:pk>/media/", EmergencyMediaListView.as_view(), name="media-list"),
    path("<uuid:pk>/media/<uuid:media_id>/", EmergencyMediaView.as_view(), name="media-detail"),
    # Volunteer availability workflow
    path("available/", AvailableEmergenciesView.as_view(), name="available-list"),
    path("available/<uuid:pk>/", AvailableEmergencyDetailView.as_view(), name="available-detail"),
    path("available/<uuid:pk>/offer/", VolunteerOfferCreateView.as_view(), name="volunteer-offer"),
    path("my-offers/", MyVolunteerOffersView.as_view(), name="my-offers"),
    # Voice / video call room for one emergency (reporter, confirmed volunteer or admin)
    path("<uuid:pk>/call-room/", CallRoomView.as_view(), name="call-room"),
    # Incoming-call alerts: start a ring, poll for rings, dismiss (join/decline), end (caller hung up)
    path("<uuid:pk>/call-ring/", CallRingCreateView.as_view(), name="call-ring"),
    path("incoming-calls/", IncomingCallsView.as_view(), name="incoming-calls"),
    path("call-rings/<uuid:ring_id>/dismiss/", CallRingDismissView.as_view(), name="call-ring-dismiss"),
    path("call-rings/<uuid:ring_id>/end/", CallRingEndView.as_view(), name="call-ring-end"),
    # Request lifecycle: volunteer progress, citizen edit/cancel/soft-delete, feedback, chat
    path("<uuid:pk>/progress/", VolunteerProgressView.as_view(), name="volunteer-progress"),
    path("detail/<uuid:pk>/edit/", CitizenEditEmergencyView.as_view(), name="citizen-edit"),
    path("track/cancel/", GuestCancelEmergencyView.as_view(), name="guest-cancel"),
    path("detail/<uuid:pk>/cancel/", CitizenCancelEmergencyView.as_view(), name="citizen-cancel"),
    path("detail/<uuid:pk>/remove/", CitizenDeleteEmergencyView.as_view(), name="citizen-remove"),
    path("<uuid:pk>/feedback/", EmergencyFeedbackView.as_view(), name="emergency-feedback"),
    path("<uuid:pk>/messages/", EmergencyMessagesView.as_view(), name="emergency-messages"),
    path("<uuid:pk>/messages/read/", EmergencyMessagesReadView.as_view(), name="emergency-messages-read"),
    path("admin/emergencies/<uuid:pk>/status/", AdminSetStatusView.as_view(), name="admin-set-status"),
    # Admin side of the same workflow
    path("admin/emergencies/", AdminEmergencyListView.as_view(), name="admin-emergency-list"),
    path("admin/emergencies/<uuid:pk>/", AdminEmergencyDetailView.as_view(), name="admin-emergency-detail"),
    path("admin/<uuid:pk>/offers/", AdminEmergencyOffersView.as_view(), name="admin-emergency-offers"),
    path("admin/offers/<uuid:offer_id>/confirm/", AdminConfirmOfferView.as_view(), name="admin-confirm-offer"),
    path("admin/offers/<uuid:offer_id>/decline/", AdminDeclineOfferView.as_view(), name="admin-decline-offer"),
    # Response team (Admin adds more volunteers to one request)
    path(
        "admin/<uuid:pk>/available-volunteers/",
        AdminAvailableVolunteersView.as_view(),
        name="admin-available-volunteers",
    ),
    path("admin/<uuid:pk>/team/", AdminAddTeamMemberView.as_view(), name="admin-team-add"),
    path("admin/offers/<uuid:offer_id>/remove/", AdminRemoveTeamMemberView.as_view(), name="admin-team-remove"),
    path("admin/assignments/", AdminAssignmentsView.as_view(), name="admin-assignments"),
    path("admin/feedback/", AdminFeedbackListView.as_view(), name="admin-feedback"),
    path("admin/monitoring/", AdminLiveMonitoringView.as_view(), name="admin-monitoring"),
    # In-app live notifications (all logged-in roles: Admin, Volunteer, Citizen)
    path("notifications/", NotificationListView.as_view(), name="notifications-list"),
    path("notifications/unread-count/", NotificationUnreadCountView.as_view(), name="notifications-unread-count"),
    path("notifications/read-all/", NotificationMarkAllReadView.as_view(), name="notifications-read-all"),
    path("notifications/<uuid:pk>/read/", NotificationMarkReadView.as_view(), name="notifications-mark-read"),
]
