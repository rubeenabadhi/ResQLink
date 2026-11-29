from django.contrib.auth import get_user_model
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from .models import UserRole
from .permissions import IsAdminRole
from .serializers import (
    CitizenRegisterSerializer,
    VolunteerRegisterSerializer,
    LoginSerializer,
    RefreshTokenSerializer,
    UserProfileSerializer,
    UserSummarySerializer,
    VolunteerVerificationSerializer
)

User = get_user_model()


class RegisterCitizenView(APIView):
    """
    Register a new Citizen account (Tier 01 - Civilian).
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = CitizenRegisterSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            return Response({
                "message": "Citizen registered successfully.",
                "user": UserSummarySerializer(user).data
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class RegisterVolunteerView(APIView):
    """
    Register a new Volunteer account (Tier 02 - Active Ops).
    Requires skills, phone number, and optional vehicle capacity.
    Account remains unverified until approved by Coordinator/Admin.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = VolunteerRegisterSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            return Response({
                "message": "Volunteer registered successfully. Your account is pending Coordinator/Admin verification.",
                "user": UserSummarySerializer(user).data
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# Backward-compatible alias
RegisterView = RegisterCitizenView


class LoginView(APIView):
    """
    Unified login for Citizens, Volunteers, and Admins.
    Returns JWT access and refresh tokens along with role and verification status.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        if serializer.is_valid():
            return Response(serializer.validated_data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class RefreshTokenView(APIView):
    """
    Refresh expired access token with valid refresh token.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RefreshTokenSerializer(data=request.data)
        if serializer.is_valid():
            return Response(serializer.validated_data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class UserProfileView(APIView):
    """
    Get or update profile of the authenticated user (Citizen, Volunteer, or Admin).
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = UserProfileSerializer(request.user)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def put(self, request):
        serializer = UserProfileSerializer(request.user, data=request.data, partial=False)
        if serializer.is_valid():
            serializer.save()
            return Response({
                "message": "Profile updated successfully.",
                "user": serializer.data
            }, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    def patch(self, request):
        serializer = UserProfileSerializer(request.user, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return Response({
                "message": "Profile updated successfully.",
                "user": serializer.data
            }, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        return Response({"message": "Logged out successfully."}, status=status.HTTP_200_OK)


# ============================================================================
# Admin / Coordinator Endpoints
# ============================================================================

class AdminVolunteerListView(APIView):
    """
    List all volunteers for Admin/Coordinator review.
    Filterable by verification status: ?status=pending or ?status=verified
    """
    permission_classes = [IsAdminRole]

    def get(self, request):
        filter_status = request.query_params.get('status')
        queryset = User.objects.filter(role=UserRole.VOLUNTEER).order_by('-created_at')

        if filter_status == 'pending':
            queryset = queryset.filter(is_verified=False)
        elif filter_status == 'verified':
            queryset = queryset.filter(is_verified=True)

        serializer = VolunteerVerificationSerializer(queryset, many=True)
        return Response({
            "count": queryset.count(),
            "results": serializer.data
        }, status=status.HTTP_200_OK)


class AdminVerifyVolunteerView(APIView):
    """
    Admin verifies and activates a volunteer account.
    """
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        volunteer = get_object_or_404(User, pk=pk, role=UserRole.VOLUNTEER)
        volunteer.is_verified = True
        volunteer.save()
        return Response({
            "message": f"Volunteer '{volunteer.username}' has been successfully verified by Administrator.",
            "volunteer": VolunteerVerificationSerializer(volunteer).data
        }, status=status.HTTP_200_OK)


class AdminDashboardStatsView(APIView):
    """
    Admin system metrics overview.
    """
    permission_classes = [IsAdminRole]

    def get(self, request):
        from emergencies.models import EmergencyRequest

        total_citizens = User.objects.filter(role=UserRole.CITIZEN).count()
        total_volunteers = User.objects.filter(role=UserRole.VOLUNTEER).count()
        verified_volunteers = User.objects.filter(role=UserRole.VOLUNTEER, is_verified=True).count()
        pending_volunteers = total_volunteers - verified_volunteers

        total_emergencies = EmergencyRequest.objects.count()
        active_emergencies = EmergencyRequest.objects.exclude(status__in=['RESOLVED', 'CANCELLED']).count()

        return Response({
            "users": {
                "citizens_count": total_citizens,
                "volunteers_count": total_volunteers,
                "verified_volunteers": verified_volunteers,
                "pending_verification": pending_volunteers,
            },
            "emergencies": {
                "total": total_emergencies,
                "active": active_emergencies,
            }
        }, status=status.HTTP_200_OK)
