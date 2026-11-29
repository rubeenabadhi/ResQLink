from django.contrib.auth import get_user_model
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from .models import UserRole, EmailOTP
from .permissions import IsAdminRole
from .utils import create_and_send_otp
from .serializers import (
    CitizenRegisterSerializer,
    VolunteerRegisterSerializer,
    VerifyEmailOTPSerializer,
    ResendOTPSerializer,
    ForgotPasswordRequestSerializer,
    ResetPasswordWithOTPSerializer,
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
    Generates and sends a 6-digit Email OTP to verify the account.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = CitizenRegisterSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            return Response({
                "message": f"Registration successful. A 6-digit verification OTP has been sent to {user.email}.",
                "user": UserSummarySerializer(user).data
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class RegisterVolunteerView(APIView):
    """
    Register a new Volunteer account (Tier 02 - Active Ops).
    Generates and sends a 6-digit Email OTP to verify the email address.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = VolunteerRegisterSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.save()
            return Response({
                "message": f"Volunteer registered successfully. A 6-digit OTP has been sent to {user.email}.",
                "user": UserSummarySerializer(user).data
            }, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


RegisterView = RegisterCitizenView


class VerifyEmailOTPView(APIView):
    """
    Verify 6-digit email OTP after registration.
    On successful verification, returns JWT access and refresh tokens for automatic login.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = VerifyEmailOTPSerializer(data=request.data)
        if serializer.is_valid():
            return Response(serializer.validated_data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class ResendOTPView(APIView):
    """
    Resend a fresh 6-digit OTP to the specified email address.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = ResendOTPSerializer(data=request.data)
        if serializer.is_valid():
            email = serializer.validated_data['email']
            purpose = serializer.validated_data.get('purpose', EmailOTP.PURPOSE_REGISTRATION)
            create_and_send_otp(email, purpose=purpose)
            return Response({
                "message": f"A new OTP has been sent to {email}."
            }, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class ForgotPasswordView(APIView):
    """
    Request password reset OTP via email.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = ForgotPasswordRequestSerializer(data=request.data)
        if serializer.is_valid():
            user = serializer.validated_data['user']
            create_and_send_otp(user.email, purpose=EmailOTP.PURPOSE_PASSWORD_RESET)
            return Response({
                "message": f"Password reset code sent to {user.email}."
            }, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class ResetPasswordView(APIView):
    """
    Reset password using 6-digit OTP code received in email.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = ResetPasswordWithOTPSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response({
                "message": "Password reset successfully. You can now login with your new password."
            }, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class LoginView(APIView):
    """
    Unified login for Citizens, Volunteers, and Admins.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        if serializer.is_valid():
            return Response(serializer.validated_data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class RefreshTokenView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = RefreshTokenSerializer(data=request.data)
        if serializer.is_valid():
            return Response(serializer.validated_data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class UserProfileView(APIView):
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
# Admin Endpoints
# ============================================================================

class AdminVolunteerListView(APIView):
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
