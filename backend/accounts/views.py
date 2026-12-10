import io
import uuid
from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from PIL import Image, ImageOps
from rest_framework import status
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.throttling import SimpleRateThrottle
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
    VolunteerVerificationSerializer,
    GoogleAuthSerializer,
    ChangePasswordSerializer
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


class GoogleAuthView(APIView):
    """
    Authenticate or register Citizen via Google OAuth.
    Returns JWT tokens and user profile.
    """
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = GoogleAuthSerializer(data=request.data)
        if serializer.is_valid():
            return Response(serializer.validated_data, status=status.HTTP_200_OK)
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
        queryset = User.objects.filter(role=UserRole.VOLUNTEER).order_by('-created_at')

        # ?status=pending -> waiting for approval, ?status=verified -> approved
        verified_filter = {'pending': False, 'verified': True}.get(request.query_params.get('status'))
        if verified_filter is not None:
            queryset = queryset.filter(is_verified=verified_filter)

        results = VolunteerVerificationSerializer(queryset, many=True).data
        return Response({"count": len(results), "results": results}, status=status.HTTP_200_OK)   # no extra COUNT query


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
    """Quick counts (the full Admin dashboard is /admin/dashboard/). Two queries in total."""
    permission_classes = [IsAdminRole]

    def get(self, request):
        from django.db.models import Count, Q
        from emergencies.models import EmergencyRequest

        users = User.objects.aggregate(
            citizens=Count('id', filter=Q(role=UserRole.CITIZEN)),
            volunteers=Count('id', filter=Q(role=UserRole.VOLUNTEER)),
            verified=Count('id', filter=Q(role=UserRole.VOLUNTEER, is_verified=True)),
        )
        emergencies = EmergencyRequest.objects.aggregate(
            total=Count('id'),
            active=Count('id', filter=~Q(status__in=['RESOLVED', 'CANCELLED'])),
        )
        return Response({
            "users": {
                "citizens_count": users['citizens'],
                "volunteers_count": users['volunteers'],
                "verified_volunteers": users['verified'],
                "pending_verification": users['volunteers'] - users['verified'],
            },
            "emergencies": emergencies,
        }, status=status.HTTP_200_OK)


# ============================================================================
# Profile picture + password change (logged-in user, own account only)
# ============================================================================

class _UserThrottle(SimpleRateThrottle):
    """Limit by the logged-in user so one account cannot spam uploads / password guesses."""
    def get_cache_key(self, request, view):
        return self.cache_format % {'scope': self.scope, 'ident': str(request.user.pk)}


class AvatarUploadThrottle(_UserThrottle):
    scope = 'avatar'
    rate = '20/hour'


class ChangePasswordThrottle(_UserThrottle):
    scope = 'change_password'
    rate = '10/hour'


MAX_AVATAR_BYTES = 2 * 1024 * 1024          # 2 MB
ALLOWED_AVATAR_FORMATS = {'JPEG', 'PNG', 'WEBP'}


class AvatarView(APIView):
    """
    GET    -> the logged-in user's own profile picture (never publicly reachable)
    POST   -> upload / replace it (multipart field "avatar", JPG/PNG/WEBP, max 2 MB)
    DELETE -> remove it
    """
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def get_throttles(self):
        # Only uploads are throttled; viewing your own picture is free
        return [AvatarUploadThrottle()] if self.request.method == 'POST' else []

    def get(self, request):
        if not request.user.avatar:
            raise Http404
        try:
            response = FileResponse(request.user.avatar.open('rb'), content_type='image/jpeg')
        except FileNotFoundError:
            raise Http404
        response['Cache-Control'] = 'private, no-cache'
        response['X-Content-Type-Options'] = 'nosniff'
        return response

    def post(self, request):
        f = request.FILES.get('avatar')
        if not f:
            return Response({'avatar': ['Choose a photo to upload.']}, status=status.HTTP_400_BAD_REQUEST)
        if f.size > MAX_AVATAR_BYTES:
            return Response({'avatar': ['Photo must be smaller than 2 MB.']}, status=status.HTTP_400_BAD_REQUEST)
        try:
            # Check the real file content, not the file name or the browser-supplied type
            img = Image.open(f)
            fmt = img.format
            img.verify()
            f.seek(0)
            img = Image.open(f)
        except Exception:
            return Response({'avatar': ['This file is not a valid image.']}, status=status.HTTP_400_BAD_REQUEST)
        if fmt not in ALLOWED_AVATAR_FORMATS:
            return Response({'avatar': ['Only JPG, PNG or WEBP photos are allowed.']}, status=status.HTTP_400_BAD_REQUEST)

        # Re-encode: fixes rotation, drops hidden metadata (e.g. GPS), caps the size, always saves as JPEG
        img = ImageOps.exif_transpose(img)
        if img.mode in ('RGBA', 'LA', 'P'):
            rgba = img.convert('RGBA')
            background = Image.new('RGB', rgba.size, (255, 255, 255))
            background.paste(rgba, mask=rgba.split()[-1])
            img = background
        else:
            img = img.convert('RGB')
        img.thumbnail((512, 512))
        buffer = io.BytesIO()
        img.save(buffer, format='JPEG', quality=88)

        user = request.user
        if user.avatar:
            user.avatar.delete(save=False)            # remove the old file from disk
        user.avatar.save(f'{uuid.uuid4().hex}.jpg', ContentFile(buffer.getvalue()), save=False)
        user.save(update_fields=['avatar', 'updated_at'])
        return Response({'message': 'Profile picture updated.', 'has_avatar': True}, status=status.HTTP_200_OK)

    def delete(self, request):
        user = request.user
        if user.avatar:
            user.avatar.delete(save=False)
            user.avatar = None
            user.save(update_fields=['avatar', 'updated_at'])
        return Response({'message': 'Profile picture removed.', 'has_avatar': False}, status=status.HTTP_200_OK)


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ChangePasswordThrottle]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        if serializer.is_valid():
            serializer.save()
            return Response({'message': 'Password updated successfully.'}, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)