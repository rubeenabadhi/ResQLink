# This is a JWT Authentication System for ResQLink
# it creates and validates JWT tokens for users
import base64
import hashlib
import hmac
import json
import time
from typing import Dict, Any, Tuple
from django.conf import settings
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed

User = get_user_model()


def _base64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("utf-8")


def _base64url_decode(data: str) -> bytes:
    padding = "=" * (4 - (len(data) % 4))
    return base64.urlsafe_b64decode((data + padding).encode("utf-8"))


def _sign(message: str, secret: str) -> str:
    sig = hmac.new(secret.encode("utf-8"), message.encode("utf-8"), hashlib.sha256).digest()
    return _base64url_encode(sig)


def encode_jwt(payload: Dict[str, Any], secret: str = None) -> str:
    if secret is None:
        secret = settings.SECRET_KEY
    header = {"alg": "HS256", "typ": "JWT"}
    header_json = json.dumps(header, separators=(",", ":")).encode("utf-8")
    payload_json = json.dumps(payload, separators=(",", ":")).encode("utf-8")

    header_b64 = _base64url_encode(header_json)
    payload_b64 = _base64url_encode(payload_json)
    message = f"{header_b64}.{payload_b64}"
    signature = _sign(message, secret)
    return f"{message}.{signature}"


def decode_jwt(token: str, secret: str = None) -> Dict[str, Any]:
    if secret is None:
        secret = settings.SECRET_KEY
    token = token.strip()
    parts = token.split(".")
    if len(parts) != 3:
        raise AuthenticationFailed("Invalid token structure.")

    header_b64, payload_b64, signature = parts
    expected_sig = _sign(f"{header_b64}.{payload_b64}", secret)
    if not hmac.compare_digest(signature, expected_sig):
        raise AuthenticationFailed("Invalid token signature.")

    try:
        payload_bytes = _base64url_decode(payload_b64)
        payload = json.loads(payload_bytes.decode("utf-8"))
    except Exception:
        raise AuthenticationFailed("Failed to decode token payload.")

    exp = payload.get("exp")
    if exp and exp < time.time():
        raise AuthenticationFailed("Token has expired.")

    return payload


def generate_tokens_for_user(user) -> Dict[str, str]:
    now = int(time.time())
    # Every login (password, Google, email-OTP, admin) issues tokens here, so this is the one place
    # that records "last login". A queryset update avoids triggering model save signals.
    login_time = timezone.now()
    type(user).objects.filter(pk=user.pk).update(last_login=login_time)
    user.last_login = login_time
    access_lifetime = getattr(settings, "JWT_ACCESS_TOKEN_LIFETIME_SECONDS", 60 * 60)  # 1 hour
    refresh_lifetime = getattr(settings, "JWT_REFRESH_TOKEN_LIFETIME_SECONDS", 7 * 24 * 60 * 60)  # 7 days

    access_payload = {
        "token_type": "access",
        "user_id": str(user.id),
        "username": user.username,
        "email": user.email,
        "role": user.role,
        "iat": now,
        "exp": now + access_lifetime,
    }

    refresh_payload = {
        "token_type": "refresh",
        "user_id": str(user.id),
        "iat": now,
        "exp": now + refresh_lifetime,
    }

    return {
        "access": encode_jwt(access_payload),
        "refresh": encode_jwt(refresh_payload),
    }


class JWTAuthentication(BaseAuthentication):
    keyword = "Bearer"

    def authenticate(self, request) -> Tuple[Any, Dict[str, Any]]:
        auth_bytes = get_authorization_header(request)
        if not auth_bytes:
            return None

        try:
            auth_str = auth_bytes.decode("utf-8").strip().strip("\"'")
        except UnicodeError:
            raise AuthenticationFailed("Invalid token encoding.")

        if not auth_str:
            return None

        parts = auth_str.split()
        token = None

        if len(parts) == 1:
            token = parts[0]
        else:
            # Tolerant parsing: removes redundant prefixes ('Bearer', 'jwt')
            # Handles Swagger UI double-prefixing: 'Bearer Bearer <token>'
            clean_parts = [p for p in parts if p.lower() not in ("bearer", "jwt")]
            if clean_parts:
                token = clean_parts[-1]
            else:
                raise AuthenticationFailed("Invalid Authorization header.")

        if not token or token.count(".") != 2:
            return None

        payload = decode_jwt(token)
        if payload.get("token_type") != "access":
            raise AuthenticationFailed("Token is not a valid access token.")

        user_id = payload.get("user_id")
        if not user_id:
            raise AuthenticationFailed("Token does not contain user identification.")

        try:
            user = User.objects.get(id=user_id)
        except User.DoesNotExist:
            raise AuthenticationFailed("User not found.")

        if not user.is_active:
            raise AuthenticationFailed("User account is inactive or disabled.")

        return (user, payload)

    def authenticate_header(self, request):
        return f'{self.keyword} realm="api"'
