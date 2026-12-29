"""
Admin panel API: Admin login, Dashboard numbers, User Management (list / details / block / unblock).

Everything here is real data from the database. Sections that have no data yet
(facilities, donations, assignments ...) are intentionally NOT exposed.
"""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Count, DateField, Q
from django.db.models.functions import Trunc
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from .auth_helpers import authenticate_by_identifier
from .jwt_auth import generate_tokens_for_user
from .models import UserRole
from .permissions import IsAdminRole
from .serializers import UserSummarySerializer

User = get_user_model()

ACTIVE_EMERGENCY_EXCLUDE = ["RESOLVED", "CANCELLED"]
# Dashboard chart ranges: (Trunc kind, number of buckets)
TREND_RANGES = {"daily": ("day", 14), "weekly": ("week", 8), "monthly": ("month", 6)}
MAX_PAGE_SIZE = 50
USER_ORDERING = {"created_at", "-created_at", "username", "-username", "last_login", "-last_login"}


def is_admin_user(user):
    """Same rule as the IsAdminRole permission."""
    return user.role == UserRole.ADMIN or user.is_staff or user.is_superuser


# ----------------------------------------------------------------------------
# Admin login
# ----------------------------------------------------------------------------
class AdminLoginThrottle(SimpleRateThrottle):
    """Slows down password guessing on the admin door: 10 attempts per minute per IP."""

    scope = "admin_login"

    def get_rate(self):
        return "10/min"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class AdminLoginSerializer(serializers.Serializer):
    username = serializers.CharField()  # username or email
    password = serializers.CharField(write_only=True, style={"input_type": "password"})

    def validate(self, attrs):
        user = authenticate_by_identifier(attrs["username"], attrs["password"])
        # One message for: unknown user, wrong password and "valid user but not an admin".
        if user is None or not is_admin_user(user):
            raise serializers.ValidationError({"detail": "Invalid administrator credentials."})
        if not user.is_active:
            raise serializers.ValidationError({"detail": "This account has been disabled."})
        return {"user": UserSummarySerializer(user).data, "tokens": generate_tokens_for_user(user)}


class AdminLoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AdminLoginThrottle]

    def post(self, request):
        serializer = AdminLoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data, status=status.HTTP_200_OK)


# ----------------------------------------------------------------------------
# Dashboard
# ----------------------------------------------------------------------------
def _recent_emergency_row(e, names):
    return {
        "id": str(e.id),
        "tracking_id": e.tracking_id,
        "title": e.title,
        "emergency_type": e.emergency_type,
        "emergency_type_display": names.get(e.emergency_type, e.emergency_type),
        "severity": e.severity,
        "status": e.status,
        "address": e.address,
        "reporter_name": e.reporter_name,
        "reporter_type": e.reporter_type,
        "created_at": e.created_at,
    }


def _bucket_starts(kind, count, today):
    """First day of each chart bucket, oldest first (days, Monday-based weeks, or calendar months)."""
    if kind == "day":
        return [today - timedelta(days=count - 1 - i) for i in range(count)]
    if kind == "week":
        monday = today - timedelta(days=today.weekday())
        return [monday - timedelta(weeks=count - 1 - i) for i in range(count)]
    starts = []
    year, month = today.year, today.month
    for _ in range(count):
        starts.append(today.replace(year=year, month=month, day=1))
        month -= 1
        if month == 0:
            year, month = year - 1, 12
    return starts[::-1]


def _per_bucket(queryset, kind):
    """{bucket start date: row count} for a queryset, grouped in the database."""
    return dict(
        queryset.annotate(bucket=Trunc("created_at", kind, output_field=DateField()))
        .values_list("bucket")
        .annotate(n=Count("id"))
        .order_by("bucket")
    )


def _activity_feed(limit=8):
    """Newest happenings: every status change of an emergency + new volunteer sign-ups (real data only)."""
    from emergencies.models import EmergencyStatusUpdate

    items = [
        {
            "type": "emergency",
            "status": s.status,
            "tracking_id": s.emergency.tracking_id,
            "title": s.emergency.title,
            "reporter_name": s.emergency.reporter_name,
            "by": s.updated_by.get_full_name() or s.updated_by.username if s.updated_by else "",
            "at": s.created_at,
        }
        for s in EmergencyStatusUpdate.objects.select_related("emergency", "updated_by").order_by("-created_at")[:limit]
    ]
    items += [
        {"type": "volunteer", "name": u.get_full_name() or u.username, "verified": u.is_verified, "at": u.created_at}
        for u in User.objects.filter(role=UserRole.VOLUNTEER).order_by("-created_at")[:limit]
    ]
    return sorted(items, key=lambda i: i["at"], reverse=True)[:limit]


class AdminDashboardView(APIView):
    """GET /admin/dashboard/?range=daily|weekly|monthly"""

    permission_classes = [IsAdminRole]

    def get(self, request):
        from emergencies.models import EmergencyRequest, EmergencyStatusUpdate, IncidentCategory

        now = timezone.now()
        week_ago = now - timedelta(days=7)

        users = User.objects.aggregate(
            total=Count("id"),
            citizens=Count("id", filter=Q(role=UserRole.CITIZEN)),
            volunteers=Count("id", filter=Q(role=UserRole.VOLUNTEER)),
            admins=Count("id", filter=Q(role=UserRole.ADMIN)),
            verified_volunteers=Count("id", filter=Q(role=UserRole.VOLUNTEER, is_verified=True)),
            pending_volunteers=Count("id", filter=Q(role=UserRole.VOLUNTEER, is_verified=False)),
            available_volunteers=Count(
                "id", filter=Q(role=UserRole.VOLUNTEER, is_verified=True, is_active=True, is_available=True)
            ),
            blocked=Count("id", filter=Q(is_active=False)),
            new_this_week=Count("id", filter=Q(created_at__gte=week_ago)),
        )

        active = ~Q(status__in=ACTIVE_EMERGENCY_EXCLUDE)
        today_start = timezone.localtime(now).replace(hour=0, minute=0, second=0, microsecond=0)
        emergencies = EmergencyRequest.objects.aggregate(
            total=Count("id"),
            active=Count("id", filter=active),
            resolved=Count("id", filter=Q(status="RESOLVED")),
            critical_active=Count("id", filter=active & Q(severity="CRITICAL")),
            today=Count("id", filter=Q(created_at__gte=today_start)),
        )
        emergencies["resolution_rate"] = (
            round(emergencies["resolved"] * 100 / emergencies["total"], 1) if emergencies["total"] else None
        )

        # Two lines for the chart: reports received vs reports resolved, per day / week / month.
        range_key = request.query_params.get("range")
        range_key = range_key if range_key in TREND_RANGES else "daily"
        kind, buckets = TREND_RANGES[range_key]
        starts = _bucket_starts(kind, buckets, timezone.localdate())
        received = _per_bucket(EmergencyRequest.objects.filter(created_at__date__gte=starts[0]), kind)
        resolved = _per_bucket(
            EmergencyStatusUpdate.objects.filter(status="RESOLVED", created_at__date__gte=starts[0]), kind
        )
        trend = [
            {"date": d.isoformat(), "received": received.get(d, 0), "resolved": resolved.get(d, 0)} for d in starts
        ]

        names = dict(IncidentCategory.objects.values_list("code", "name"))
        by_status = list(EmergencyRequest.objects.values("status").annotate(count=Count("id")).order_by("-count"))
        by_category = [
            {
                "code": row["emergency_type"],
                "name": names.get(row["emergency_type"], row["emergency_type"]),
                "count": row["count"],
            }
            for row in EmergencyRequest.objects.values("emergency_type").annotate(count=Count("id")).order_by("-count")
        ]

        recent = [_recent_emergency_row(e, names) for e in EmergencyRequest.objects.order_by("-created_at")[:6]]

        return Response(
            {
                "users": users,
                "emergencies": emergencies,
                "range": range_key,
                "trend": trend,
                "by_status": by_status,
                "by_category": by_category,
                "recent_emergencies": recent,
                "activities": _activity_feed(),
            }
        )


# ----------------------------------------------------------------------------
# User Management
# ----------------------------------------------------------------------------
class AdminUserListSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    role_display = serializers.CharField(source="get_role_display", read_only=True)
    has_avatar = serializers.SerializerMethodField()
    display_id = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "display_id",
            "username",
            "email",
            "full_name",
            "phone_number",
            "city",
            "role",
            "role_display",
            "is_active",
            "is_verified",
            "is_email_verified",
            "is_available",
            "skills",
            "vehicle_type",
            "has_avatar",
            "created_at",
            "last_login",
        ]

    def get_full_name(self, obj):
        return obj.get_full_name() or obj.username

    def get_has_avatar(self, obj):
        return bool(obj.avatar)

    def get_display_id(self, obj):
        # Readable id for the admin screens, e.g. USR-VOL-1A2B3C (the real key stays the UUID)
        return f"USR-{obj.role[:3]}-{str(obj.id)[:6].upper()}"


class AdminUserDetailSerializer(AdminUserListSerializer):
    blocked_by_username = serializers.CharField(source="blocked_by.username", read_only=True, default=None)

    class Meta(AdminUserListSerializer.Meta):
        fields = AdminUserListSerializer.Meta.fields + [
            "first_name",
            "last_name",
            "address",
            "district",
            "state",
            "pincode",
            "date_of_birth",
            "emergency_contact_name",
            "emergency_contact_phone",
            "skills",
            "vehicle_type",
            "experience_notes",
            "is_available",
            "block_reason",
            "blocked_at",
            "blocked_by_username",
        ]


class AdminUserListView(APIView):
    """GET /admin/users/?q=&role=&status=&ordering=&page=&page_size="""

    permission_classes = [IsAdminRole]

    def get(self, request):
        params = request.query_params
        qs = User.objects.all()

        role = (params.get("role") or "").upper()
        if role in UserRole.values:
            qs = qs.filter(role=role)

        state = params.get("status")
        if state == "active":
            qs = qs.filter(is_active=True)
        elif state == "blocked":
            qs = qs.filter(is_active=False)
        elif state == "pending":  # volunteers waiting for approval
            qs = qs.filter(role=UserRole.VOLUNTEER, is_verified=False, is_active=True)
        elif state == "verified":  # volunteers an Admin has already approved
            qs = qs.filter(role=UserRole.VOLUNTEER, is_verified=True, is_active=True)

        availability = params.get("availability")
        if availability == "available":
            qs = qs.filter(is_available=True)
        elif availability == "unavailable":
            qs = qs.filter(is_available=False)

        text = (params.get("q") or "").strip()
        if text:
            qs = qs.filter(
                Q(username__icontains=text)
                | Q(email__icontains=text)
                | Q(first_name__icontains=text)
                | Q(last_name__icontains=text)
                | Q(phone_number__icontains=text)
            )

        ordering = params.get("ordering")
        qs = qs.order_by(ordering if ordering in USER_ORDERING else "-created_at")

        page_size = self._int(params.get("page_size"), 10, 1, MAX_PAGE_SIZE)
        count = qs.count()
        pages = max(1, -(-count // page_size))
        page = self._int(params.get("page"), 1, 1, pages)
        rows = qs[(page - 1) * page_size : page * page_size]

        summary = User.objects.aggregate(
            total=Count("id"),
            citizens=Count("id", filter=Q(role=UserRole.CITIZEN)),
            volunteers=Count("id", filter=Q(role=UserRole.VOLUNTEER)),
            admins=Count("id", filter=Q(role=UserRole.ADMIN)),
            active=Count("id", filter=Q(is_active=True)),
            blocked=Count("id", filter=Q(is_active=False)),
            pending=Count("id", filter=Q(role=UserRole.VOLUNTEER, is_verified=False, is_active=True)),
            verified_volunteers=Count("id", filter=Q(role=UserRole.VOLUNTEER, is_verified=True, is_active=True)),
            available_volunteers=Count(
                "id", filter=Q(role=UserRole.VOLUNTEER, is_verified=True, is_active=True, is_available=True)
            ),
        )
        return Response(
            {
                "count": count,
                "page": page,
                "pages": pages,
                "page_size": page_size,
                "summary": summary,
                "results": AdminUserListSerializer(rows, many=True).data,
            }
        )

    @staticmethod
    def _int(value, default, low, high):
        try:
            return min(max(int(value), low), high)
        except (TypeError, ValueError):
            return default


def _volunteer_assignments_page(user, names, status_filter="", page=1, page_size=5):
    """
    Every emergency `user` (a volunteer) has actually worked on — a CONFIRMED row in
    volunteer_offers (a pending or declined offer never became real work, so it is left out).
    Shared by AdminUserDetailView (first page, embedded so the User Details page needs no
    second request for the common case) and AdminUserAssignmentsView (any later page, or a
    status filter, asked for from that page's "Assignments" card once there are more to show).
    status_filter: '' (all) | 'ACTIVE' (not yet resolved/cancelled) | 'COMPLETED' (resolved/cancelled).
    """
    from emergencies.models import VolunteerOffer

    base = VolunteerOffer.objects.filter(
        volunteer=user, status=VolunteerOffer.Status.CONFIRMED
    ).select_related("emergency")

    counts = {
        "total": base.count(),
        "active": base.exclude(emergency__status__in=ACTIVE_EMERGENCY_EXCLUDE).count(),
        "completed": base.filter(emergency__status__in=ACTIVE_EMERGENCY_EXCLUDE).count(),
    }

    status_filter = (status_filter or "").upper()
    if status_filter == "ACTIVE":
        qs = base.exclude(emergency__status__in=ACTIVE_EMERGENCY_EXCLUDE)
    elif status_filter == "COMPLETED":
        qs = base.filter(emergency__status__in=ACTIVE_EMERGENCY_EXCLUDE)
    else:
        qs = base
    qs = qs.order_by("-decided_at", "-created_at")

    page_size = AdminUserListView._int(page_size, 5, 1, MAX_PAGE_SIZE)
    count = qs.count()
    pages = max(1, -(-count // page_size))
    page = AdminUserListView._int(page, 1, 1, pages)
    rows = qs[(page - 1) * page_size: page * page_size]

    results = []
    for offer in rows:
        row = _recent_emergency_row(offer.emergency, names)
        row["is_lead"] = offer.is_lead
        row["confirmed_at"] = offer.decided_at
        results.append(row)

    return {"count": count, "page": page, "pages": pages, "page_size": page_size, "counts": counts, "results": results}


class AdminUserDetailView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        from emergencies.models import EmergencyRequest, IncidentCategory

        user = get_object_or_404(User.objects.select_related("blocked_by"), pk=pk)
        names = dict(IncidentCategory.objects.values_list("code", "name"))
        data = AdminUserDetailSerializer(user).data

        if user.role == UserRole.VOLUNTEER:
            # Assignments, not self-reported emergencies: those belong to citizens.
            data["assignments"] = _volunteer_assignments_page(user, names)
        else:
            reports = EmergencyRequest.objects.filter(reporter=user)
            data["reports"] = {
                "count": reports.count(),
                "active": reports.exclude(status__in=ACTIVE_EMERGENCY_EXCLUDE).count(),
                "recent": [_recent_emergency_row(e, names) for e in reports.order_by("-created_at")[:5]],
            }
        return Response(data)


class AdminUserAssignmentsView(APIView):
    """
    GET /admin/users/<id>/assignments/?status=&page=&page_size=
    Paginated version of AdminUserDetailView's embedded first page — used by the User Details
    page's "Assignments" card to fetch page 2 onward, or to switch the ACTIVE / COMPLETED filter,
    without re-fetching the rest of the user's profile.
    """
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        from emergencies.models import IncidentCategory

        user = get_object_or_404(User, pk=pk)
        if user.role != UserRole.VOLUNTEER:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        names = dict(IncidentCategory.objects.values_list("code", "name"))
        params = request.query_params
        return Response(_volunteer_assignments_page(
            user, names,
            status_filter=params.get("status", ""),
            page=params.get("page"),
            page_size=params.get("page_size"),
        ))


class BlockUserSerializer(serializers.Serializer):
    reason = serializers.CharField(min_length=10, max_length=500, trim_whitespace=True)


class AdminBlockUserView(APIView):
    """Block = is_active False. JWTAuthentication checks is_active on EVERY request, so it is instant."""

    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        target = get_object_or_404(User, pk=pk)
        if target.pk == request.user.pk:
            return Response({"detail": "You cannot block your own account."}, status=status.HTTP_400_BAD_REQUEST)
        if is_admin_user(target):
            return Response(
                {"detail": "Administrator accounts cannot be blocked here."}, status=status.HTTP_403_FORBIDDEN
            )
        if not target.is_active:
            return Response({"detail": "This user is already blocked."}, status=status.HTTP_400_BAD_REQUEST)

        serializer = BlockUserSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        target.is_active = False
        target.block_reason = serializer.validated_data["reason"]
        target.blocked_at = timezone.now()
        target.blocked_by = request.user
        target.save(update_fields=["is_active", "block_reason", "blocked_at", "blocked_by", "updated_at"])
        return Response({"message": "User blocked.", "user": AdminUserDetailSerializer(target).data})


class AdminUnblockUserView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        target = get_object_or_404(User, pk=pk)
        if target.is_active:
            return Response({"detail": "This user is not blocked."}, status=status.HTTP_400_BAD_REQUEST)
        if target.is_deleted:
            # The user deleted this account themselves; it is not a block an admin can lift
            return Response(
                {"detail": "This account was deleted by the user and cannot be unblocked."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        target.is_active = True
        target.block_reason = ""
        target.blocked_at = None
        target.blocked_by = None
        target.save(update_fields=["is_active", "block_reason", "blocked_at", "blocked_by", "updated_at"])
        return Response({"message": "User unblocked.", "user": AdminUserDetailSerializer(target).data})
