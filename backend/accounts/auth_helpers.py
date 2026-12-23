"""Small, reusable authentication helpers (used by the normal login and the Admin login)."""

from django.contrib.auth import get_user_model
from django.db.models import Q

User = get_user_model()


def find_user_by_identifier(identifier):
    """
    Look a user up by username OR email (case-insensitive) with ONE query, using Q objects.
    An exact username match wins if the text happens to match one user's username and another's email.
    """
    identifier = (identifier or "").strip()
    if not identifier:
        return None
    matches = list(User.objects.filter(Q(username__iexact=identifier) | Q(email__iexact=identifier))[:2])
    if len(matches) > 1:
        exact = [u for u in matches if u.username.lower() == identifier.lower()]
        return exact[0] if exact else None
    return matches[0] if matches else None


def authenticate_by_identifier(identifier, password):
    """
    Returns the user when the password is right, else None.
    The caller shows ONE generic error for both 'no such user' and 'wrong password',
    so an attacker cannot find out which usernames / emails exist.
    """
    user = find_user_by_identifier(identifier)
    if user is not None and user.check_password(password):
        return user
    return None
