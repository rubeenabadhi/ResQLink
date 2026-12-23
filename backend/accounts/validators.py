"""
Shared field rules for every account form (register, profile, reset password).
The React forms apply the SAME rules (src/utils/validators.js) for instant feedback,
but the backend is the real gatekeeper, so every rule is enforced here too.
"""

import re
from django.utils import timezone
from rest_framework import serializers

import unicodedata

_USERNAME = re.compile(r"^[A-Za-z0-9_.]{4,30}$")
_PINCODE = re.compile(r"^[1-9][0-9]{5}$")  # Indian PIN: 6 digits, cannot start with 0


def _is_name_text(value):
    """
    True if the text is only letters (any language), spaces and . ' - , starts with a letter and has no
    doubled separators. Unicode categories L* (letters) and M* (combining signs, needed for Malayalam
    vowel signs) are accepted; digits, symbols and emoji are not.
    """
    if not unicodedata.category(value[0]).startswith("L"):
        return False
    previous_separator = False
    for ch in value:
        separator = ch in " .'-"
        if separator and previous_separator:
            return False
        if not separator and unicodedata.category(ch)[0] not in ("L", "M"):
            return False
        previous_separator = separator
    return True


def clean_name(value, label="Name", min_len=2):
    """Person names: letters only, at least `min_len` characters."""
    value = " ".join((value or "").split())  # trim and collapse repeated spaces
    if len(value) < min_len:
        raise serializers.ValidationError(f"{label} must be at least {min_len} letters.")
    if len(value) > 50 or not _is_name_text(value):
        raise serializers.ValidationError(f"{label} can contain only letters, spaces, . ' and -.")
    return value


def clean_place(value, label="This field", min_len=3):
    """City / district / state: letters only, at least 3 characters."""
    return clean_name(value, label, min_len)


def clean_username(value):
    value = (value or "").strip()
    if not _USERNAME.match(value):
        raise serializers.ValidationError("Username must be 4-30 characters: letters, numbers, _ or . only.")
    return value


def clean_phone(value, label="Phone number"):
    """
    Indian mobile number: exactly 10 digits starting with 6-9.
    A leading +91 / 91 / 0 and spaces or dashes are tolerated and removed, so it is always stored as 10 digits.
    """
    digits = re.sub(r"[\s\-]", "", value or "")
    digits = re.sub(r"^(\+91|91|0)(?=[0-9]{10}$)", "", digits)
    if not re.fullmatch(r"[6-9][0-9]{9}", digits):
        raise serializers.ValidationError(f"{label} must be a valid 10-digit mobile number.")
    return digits


def ensure_phone_unique(phone, current_phone=None, exclude_pk=None):
    """
    A mobile number may belong to ONE account only (checked at registration and when it is changed).
    `current_phone` / `exclude_pk` let a user keep saving their own profile without tripping on their own number.
    Emergency-contact numbers are NOT checked: a relative's number can be shared.
    """
    if current_phone and phone == current_phone:
        return phone
    from django.contrib.auth import get_user_model

    taken = get_user_model().objects.filter(phone_number=phone)
    if exclude_pk:
        taken = taken.exclude(pk=exclude_pk)
    if taken.exists():
        raise serializers.ValidationError(
            "This mobile number is already registered with another account. Please use a different number or log in."
        )
    return phone


def clean_address(value, label="Address", min_len=3):
    value = " ".join((value or "").split())
    if len(value) < min_len:
        raise serializers.ValidationError(f"{label} must be at least {min_len} characters.")
    if len(value) > 300:
        raise serializers.ValidationError(f"{label} is too long (max 300 characters).")
    return value


def clean_pincode(value):
    value = (value or "").strip()
    if not _PINCODE.match(value):
        raise serializers.ValidationError("PIN code must be a valid 6-digit number.")
    return value


def clean_dob(value):
    today = timezone.localdate()
    if value > today:
        raise serializers.ValidationError("Date of birth cannot be in the future.")
    if value.year < 1900:
        raise serializers.ValidationError("Enter a valid date of birth.")
    return value


def check_password_strength(value):
    """Same rule as the checklist in the UI: 8+ characters, upper, lower, number and special character."""
    problems = []
    if len(value) < 8:
        problems.append("at least 8 characters")
    if not re.search(r"[A-Z]", value):
        problems.append("one uppercase letter")
    if not re.search(r"[a-z]", value):
        problems.append("one lowercase letter")
    if not re.search(r"[0-9]", value):
        problems.append("one number")
    if not re.search(r"[^A-Za-z0-9]", value):
        problems.append("one special character")
    if problems:
        raise serializers.ValidationError("Password needs " + ", ".join(problems) + ".")
    return value
