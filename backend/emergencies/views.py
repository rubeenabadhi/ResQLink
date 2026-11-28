from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from django.shortcuts import get_object_or_404
from .models import EmergencyRequest, EmergencyStatusUpdate
from .serializers import (
    CitizenEmergencyCreateSerializer,
    GuestEmergencyCreateSerializer,
    EmergencyDetailSerializer,
    EmergencyListSerializer,
    GuestTrackingSerializer,
    GuestTrackQuerySerializer
)


class CitizenReportEmergencyView(APIView):
    """
    Authenticated Citizen submits an emergency report.
    Automatically attaches the current authenticated citizen.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CitizenEmergencyCreateSerializer(data=request.data, context={'request': request})
        if serializer.is_valid():
            emergency = serializer.save()
            return Response({
                "message": "Emergency request submitted successfully.",
                "tracking_id": emergency.tracking_id,
                "emergency": EmergencyDetailSerializer(emergency).data
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class GuestReportEmergencyView(APIView):
    """
    Unregistered / Guest emergency report submission.
    Returns tracking_id and an unguessable guest_tracking_token for tracking.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = GuestEmergencyCreateSerializer(data=request.data)
        if serializer.is_valid():
            emergency = serializer.save()
            return Response({
                "message": "Guest emergency request submitted successfully.",
                "tracking_id": emergency.tracking_id,
                "guest_tracking_token": emergency.guest_tracking_token,
                "tracking_url": f"/api/emergencies/track/?tracking_id={emergency.tracking_id}&token={emergency.guest_tracking_token}",
                "emergency": GuestTrackingSerializer(emergency).data
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class CitizenEmergencyHistoryView(APIView):
    """
    List all emergency requests submitted by the logged-in citizen.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        emergencies = EmergencyRequest.objects.filter(reporter=request.user)
        serializer = EmergencyListSerializer(emergencies, many=True)
        return Response({
            "count": emergencies.count(),
            "results": serializer.data
        }, status=status.HTTP_200_OK)


class CitizenEmergencyDetailView(APIView):
    """
    Retrieve full details and timeline of a specific emergency request
    belonging to the authenticated citizen.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk, reporter=request.user)
        serializer = EmergencyDetailSerializer(emergency)
        return Response(serializer.data, status=status.HTTP_200_OK)


class GuestTrackEmergencyView(APIView):
    """
    Securely track guest emergency status using tracking_id and unguessable token.
    Supports both GET (query parameters) and POST (request body).
    """
    permission_classes = [AllowAny]

    def _track(self, tracking_id, token):
        if not tracking_id or not token:
            return Response(
                {"error": "Both tracking_id and token are required."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            emergency = EmergencyRequest.objects.get(
                tracking_id=tracking_id,
                guest_tracking_token=token
            )
        except EmergencyRequest.DoesNotExist:
            return Response(
                {"error": "Invalid tracking ID or token. Request not found or unauthorized."},
                status=status.HTTP_404_NOT_FOUND
            )

        serializer = GuestTrackingSerializer(emergency)
        return Response({
            "tracking_id": emergency.tracking_id,
            "status": emergency.status,
            "data": serializer.data
        }, status=status.HTTP_200_OK)

    def get(self, request):
        tracking_id = request.query_params.get('tracking_id')
        token = request.query_params.get('token')
        return self._track(tracking_id, token)

    def post(self, request):
        serializer = GuestTrackQuerySerializer(data=request.data)
        if serializer.is_valid():
            return self._track(
                serializer.validated_data['tracking_id'],
                serializer.validated_data['token']
            )
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class EmergencyMetadataView(APIView):
    """
    Returns available choices for emergency types and severity levels for UI forms.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({
            "emergency_types": [
                {"code": code, "label": label} for code, label in EmergencyRequest.Category.choices
            ],
            "severity_levels": [
                {"code": code, "label": label} for code, label in EmergencyRequest.Severity.choices
            ],
            "statuses": [
                {"code": code, "label": label} for code, label in EmergencyRequest.Status.choices
            ],
            "reporter_types": [
                {"code": code, "label": label} for code, label in EmergencyRequest.Reporter.choices
            ]
        }, status=status.HTTP_200_OK)
