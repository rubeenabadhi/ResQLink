"""Server-side verification of a Google OAuth access token.

The browser gets the token from Google's own account-chooser popup. We NEVER trust an email sent
by the client: we ask Google who the token belongs to and check it was issued for OUR client id.
"""

import json
import urllib.parse
import urllib.request

from django.conf import settings

TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo?access_token="
USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo"


class GoogleAuthError(Exception):
    """Raised with a user-safe message when the Google token cannot be accepted."""


def _get_json(url, headers=None):
    # Small helper: GET a URL and parse JSON (10s timeout so a slow Google never hangs the API)
    req = urllib.request.Request(url, headers=headers or {})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        raise GoogleAuthError("Google sign-in could not be verified. Please try again.")


def verify_google_access_token(access_token):
    """Return {'email', 'first_name', 'last_name', 'sub'} for a valid token, else raise GoogleAuthError."""
    client_id = getattr(settings, "GOOGLE_CLIENT_ID", "")
    if not client_id:
        raise GoogleAuthError("Google sign-in is not configured on the server.")

    # 1) Was this token issued to OUR app? (prevents tokens minted for some other site being replayed here)
    info = _get_json(TOKENINFO_URL + urllib.parse.quote(access_token, safe=""))
    if info.get("aud") != client_id and info.get("azp") != client_id:
        raise GoogleAuthError("Google token was not issued for this application.")

    # 2) Ask Google for the profile that belongs to the token
    profile = _get_json(USERINFO_URL, headers={"Authorization": f"Bearer {access_token}"})
    email = (profile.get("email") or "").strip().lower()
    if not email or not profile.get("email_verified"):
        raise GoogleAuthError("Your Google email address is not verified.")

    return {
        "email": email,
        "first_name": profile.get("given_name", ""),
        "last_name": profile.get("family_name", ""),
        "sub": profile.get("sub", ""),
    }
