"""
Admin-only emergency-verification endpoints."Admin can verify, reject and update
emergency priority" + the Admin side of the volunteer-availability workflow). Kept in its own
module, mirroring accounts/admin_api.py, rather than growing views.py further.
"""
from datetime import timedelta
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Avg, Count, Prefetch, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import UserRole
from accounts.permissions import IsAdminRole
from .models import CallRing, EmergencyFeedback, EmergencyRequest, EmergencyStatus, EmergencyStatusUpdate, IncidentCategory, VolunteerOffer
from .serializers import AdminOfferSerializer, EmergencyListSerializer, EmergencyDetailSerializer

# Statuses where "does this have a volunteer waiting on a decision" is actually relevant —
# used to power the ?needs_attention=true filter on the list view.
PENDING_OFFER_STATUSES = [EmergencyStatus.REPORTED, EmergencyStatus.VERIFIED, EmergencyStatus.ACKNOWLEDGED]


class AdminEmergencyListView(APIView):
    """
    GET /emergencies/admin/emergencies/
    Every emergency request in the system, newest first — the entry point the Admin uses to pick
    one and manage its volunteer offers. Optional ?status=VERIFIED filters by lifecycle status;
    ?needs_attention=true narrows to open requests that have at least one PENDING offer waiting
    on an Admin decision (this is what drives the "Pending Responses" style count on the Admin side).
    """
    permission_classes = [IsAdminRole]

    def get(self, request):
        emergencies = EmergencyRequest.objects.select_related('reporter').order_by('-created_at')

        status_filter = request.query_params.get('status')
        if status_filter:
            emergencies = emergencies.filter(status=status_filter.upper())

        if request.query_params.get('needs_attention', '').lower() == 'true':
            emergencies = emergencies.filter(
                status__in=PENDING_OFFER_STATUSES,
                volunteer_offers__status=VolunteerOffer.Status.PENDING,
            ).distinct()

        q = (request.query_params.get('q') or '').strip()
        if q:
            q_id = q.lstrip('#')
            emergencies = emergencies.filter(
                Q(tracking_id__icontains=q_id)
                | Q(title__icontains=q)
                | Q(address__icontains=q)
                | Q(landmark__icontains=q)
                | Q(reporter_name__icontains=q)
                | Q(reporter_phone__icontains=q)
            )

        serializer = EmergencyListSerializer(emergencies, many=True)
        return Response({"count": emergencies.count(), "results": serializer.data}, status=status.HTTP_200_OK)


class AdminEmergencyDetailView(APIView):
    """GET /emergencies/admin/emergencies/<pk>/ — full detail of any single emergency request,
    regardless of who reported it (the Admin isn't restricted to their own reports)."""
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        return Response(EmergencyDetailSerializer(emergency).data, status=status.HTTP_200_OK)


class AdminEmergencyOffersView(APIView):
    """GET /emergencies/admin/<pk>/offers/ — every volunteer offer on one emergency (any status),
    so the Admin sees who is pending as well as who was already confirmed/declined."""
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        offers = VolunteerOffer.objects.filter(emergency=emergency).select_related('volunteer', 'decided_by')
        return Response({"count": offers.count(), "results": AdminOfferSerializer(offers, many=True).data}, status=status.HTTP_200_OK)


class AdminConfirmOfferView(APIView):
    """
    POST /emergencies/admin/offers/<offer_id>/confirm/
    Confirms this one offer: the volunteer is assigned to the emergency. Every other PENDING
    offer on the same emergency is auto-declined (only one volunteer can be assigned), and the
    emergency moves to ASSIGNED with a status-history entry recording who confirmed it.
    """
    permission_classes = [IsAdminRole]

    def post(self, request, offer_id):
        offer = get_object_or_404(VolunteerOffer, pk=offer_id)
        if offer.status != VolunteerOffer.Status.PENDING:
            return Response({"detail": "This offer has already been decided."}, status=status.HTTP_400_BAD_REQUEST)

        emergency = offer.emergency
        if emergency.status not in (EmergencyStatus.REPORTED, EmergencyStatus.VERIFIED, EmergencyStatus.ACKNOWLEDGED, EmergencyStatus.ASSIGNED):
            return Response({"detail": "This request can no longer accept an assignment."}, status=status.HTTP_400_BAD_REQUEST)

        now = timezone.now()
        with transaction.atomic():
            offer.status = VolunteerOffer.Status.CONFIRMED
            offer.decided_by = request.user
            offer.decided_at = now
            # The volunteer confirmed first becomes the team lead
            offer.is_lead = True
            offer.team_role = offer.team_role or 'Team Lead'
            offer.save(update_fields=['status', 'decided_by', 'decided_at', 'is_lead', 'team_role'])

            VolunteerOffer.objects.filter(
                emergency=emergency, status=VolunteerOffer.Status.PENDING
            ).exclude(pk=offer.pk).update(status=VolunteerOffer.Status.DECLINED, decided_by=request.user, decided_at=now)

            if emergency.status != EmergencyStatus.ASSIGNED:
                emergency.status = EmergencyStatus.ASSIGNED
                emergency.save(update_fields=['status', 'updated_at'])
                EmergencyStatusUpdate.objects.create(
                    emergency=emergency, status=EmergencyStatus.ASSIGNED,
                    notes=f"Assigned to volunteer {offer.volunteer.get_full_name() or offer.volunteer.username}.",
                    updated_by=request.user,
                )

        return Response(AdminOfferSerializer(offer).data, status=status.HTTP_200_OK)


class AdminDeclineOfferView(APIView):
    """POST /emergencies/admin/offers/<offer_id>/decline/ — turn down one pending offer without
    assigning anyone (the emergency stays open for other volunteers to offer on)."""
    permission_classes = [IsAdminRole]

    def post(self, request, offer_id):
        offer = get_object_or_404(VolunteerOffer, pk=offer_id)
        if offer.status != VolunteerOffer.Status.PENDING:
            return Response({"detail": "This offer has already been decided."}, status=status.HTTP_400_BAD_REQUEST)

        offer.status = VolunteerOffer.Status.DECLINED
        offer.decided_by = request.user
        offer.decided_at = timezone.now()
        offer.save(update_fields=['status', 'decided_by', 'decided_at'])
        return Response(AdminOfferSerializer(offer).data, status=status.HTTP_200_OK)


# ----------------------------------------------------------------------------
# Response team: the Admin adds more volunteers when one person cannot handle a request alone
# ----------------------------------------------------------------------------
LIVE_STATUSES = [EmergencyStatus.ASSIGNED, EmergencyStatus.IN_PROGRESS]
MAX_TEAM_SIZE = 10


class AdminAvailableVolunteersView(APIView):
    """
    GET /emergencies/admin/<pk>/available-volunteers/?q=&skill=
    Verified, active volunteers who could join this request's team: not already in it, and (unless
    they marked themselves unavailable) not busy on another live assignment. Newest-free first.
    """
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        User = get_user_model()
        in_team = VolunteerOffer.objects.filter(emergency=emergency, status=VolunteerOffer.Status.CONFIRMED).values('volunteer_id')
        volunteers = User.objects.filter(role=UserRole.VOLUNTEER, is_verified=True, is_active=True) \
            .exclude(pk__in=in_team) \
            .annotate(active_assignments=Count(
                'emergency_offers',
                filter=Q(emergency_offers__status=VolunteerOffer.Status.CONFIRMED, emergency_offers__emergency__status__in=LIVE_STATUSES),
            ))

        q = (request.query_params.get('q') or '').strip()
        if q:
            volunteers = volunteers.filter(
                Q(first_name__icontains=q) | Q(last_name__icontains=q) | Q(username__icontains=q) | Q(skills__icontains=q)
            )
        skill = (request.query_params.get('skill') or '').strip()
        if skill:
            volunteers = volunteers.filter(skills__icontains=skill)

        results = [{
            'id': str(u.id),
            'name': u.get_full_name() or u.username,
            'phone': u.phone_number,
            'skills': u.skills,
            'vehicle_type': u.vehicle_type,
            'city': u.city,
            'is_available': u.is_available,
            'active_assignments': u.active_assignments,
        } for u in volunteers.order_by('-is_available', 'active_assignments', 'first_name')[:100]]
        return Response({"count": len(results), "results": results}, status=status.HTTP_200_OK)


class AdminAddTeamMemberView(APIView):
    """
    POST /emergencies/admin/<pk>/team/   body: { "volunteer_id": "<uuid>", "team_role": "Dinghy Co-pilot" }
    Adds one more volunteer to the response team of a request that already has a lead. If the volunteer
    had a pending offer on this request it is confirmed; otherwise a confirmed entry is created directly.
    """
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        emergency = get_object_or_404(EmergencyRequest, pk=pk)
        if emergency.status not in LIVE_STATUSES:
            return Response({"detail": "Team members can be added once a lead volunteer is assigned."}, status=status.HTTP_400_BAD_REQUEST)
        if VolunteerOffer.objects.filter(emergency=emergency, status=VolunteerOffer.Status.CONFIRMED).count() >= MAX_TEAM_SIZE:
            return Response({"detail": f"A response team can have at most {MAX_TEAM_SIZE} volunteers."}, status=status.HTTP_400_BAD_REQUEST)

        User = get_user_model()
        try:
            volunteer = User.objects.filter(
                pk=request.data.get('volunteer_id'), role=UserRole.VOLUNTEER, is_verified=True, is_active=True
            ).first()
        except (ValueError, TypeError, DjangoValidationError):
            volunteer = None
        if not volunteer:
            return Response({"detail": "Choose a verified, active volunteer."}, status=status.HTTP_400_BAD_REQUEST)

        team_role = str(request.data.get('team_role') or '').strip()[:80] or 'Team Member'
        now = timezone.now()
        name = volunteer.get_full_name() or volunteer.username

        with transaction.atomic():
            offer = VolunteerOffer.objects.filter(emergency=emergency, volunteer=volunteer, status__in=[VolunteerOffer.Status.PENDING, VolunteerOffer.Status.CONFIRMED]).first()
            if offer and offer.status == VolunteerOffer.Status.CONFIRMED:
                return Response({"detail": f"{name} is already on this team."}, status=status.HTTP_400_BAD_REQUEST)
            if offer:
                offer.status = VolunteerOffer.Status.CONFIRMED
            else:
                offer = VolunteerOffer(emergency=emergency, volunteer=volunteer, status=VolunteerOffer.Status.CONFIRMED, added_by_admin=True)
            offer.team_role = team_role
            offer.decided_by = request.user
            offer.decided_at = now
            offer.save()
            EmergencyStatusUpdate.objects.create(
                emergency=emergency, status=emergency.status,
                notes=f"{name} was added to the response team as {team_role}.",
                updated_by=request.user,
            )
        return Response(AdminOfferSerializer(offer).data, status=status.HTTP_201_CREATED)


class AdminRemoveTeamMemberView(APIView):
    """POST /emergencies/admin/offers/<offer_id>/remove/ — take a (non-lead) volunteer off the team."""
    permission_classes = [IsAdminRole]

    def post(self, request, offer_id):
        offer = get_object_or_404(VolunteerOffer.objects.select_related('emergency', 'volunteer'), pk=offer_id)
        if offer.status != VolunteerOffer.Status.CONFIRMED:
            return Response({"detail": "This volunteer is not on the team."}, status=status.HTTP_400_BAD_REQUEST)
        if offer.is_lead:
            return Response({"detail": "The team lead cannot be removed. Add another volunteer to the team first."}, status=status.HTTP_400_BAD_REQUEST)

        name = offer.volunteer.get_full_name() or offer.volunteer.username
        with transaction.atomic():
            offer.status = VolunteerOffer.Status.DECLINED
            offer.decided_by = request.user
            offer.decided_at = timezone.now()
            offer.save(update_fields=['status', 'decided_by', 'decided_at'])
            EmergencyStatusUpdate.objects.create(
                emergency=offer.emergency, status=offer.emergency.status,
                notes=f"{name} was removed from the response team.",
                updated_by=request.user,
            )
        return Response(AdminOfferSerializer(offer).data, status=status.HTTP_200_OK)


class AdminAssignmentsView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        confirmed_qs = VolunteerOffer.objects.filter(
            status=VolunteerOffer.Status.CONFIRMED
        ).select_related('volunteer').order_by('-is_lead', 'decided_at')

        base = EmergencyRequest.objects.filter(
            volunteer_offers__status=VolunteerOffer.Status.CONFIRMED
        ).distinct().prefetch_related(
            Prefetch('volunteer_offers', queryset=confirmed_qs, to_attr='confirmed_team')
        ).order_by('-updated_at')

        counts = {
            'live': base.filter(status__in=LIVE_STATUSES).count(),
            'assigned': base.filter(status=EmergencyStatus.ASSIGNED).count(),
            'in_progress': base.filter(status=EmergencyStatus.IN_PROGRESS).count(),
            'awaiting_signoff': base.filter(status=EmergencyStatus.IN_PROGRESS, completion_requested_at__isnull=False).count(),
            'completed': base.filter(status__in=[EmergencyStatus.RESOLVED, EmergencyStatus.CANCELLED]).count(),
        }

        status_filter = (request.query_params.get('status') or '').upper()
        if status_filter == 'LIVE':
            qs = base.filter(status__in=LIVE_STATUSES)
        elif status_filter == 'AWAITING_SIGNOFF':
            qs = base.filter(status=EmergencyStatus.IN_PROGRESS, completion_requested_at__isnull=False)
        elif status_filter == 'COMPLETED':
            qs = base.filter(status__in=[EmergencyStatus.RESOLVED, EmergencyStatus.CANCELLED])
        elif status_filter in (EmergencyStatus.ASSIGNED, EmergencyStatus.IN_PROGRESS, EmergencyStatus.RESOLVED, EmergencyStatus.CANCELLED):
            qs = base.filter(status=status_filter)
        else:
            qs = base

        q = (request.query_params.get('q') or '').strip()
        if q:
            q_id = q.lstrip('#')
            if q_id.upper().startswith('ASN-'):
                q_id = f"EMG-{q_id[4:]}"
            qs = qs.filter(
                Q(tracking_id__icontains=q_id)
                | Q(title__icontains=q)
                | Q(address__icontains=q)
                | Q(landmark__icontains=q)
                | Q(volunteer_offers__volunteer__first_name__icontains=q)
                | Q(volunteer_offers__volunteer__last_name__icontains=q)
                | Q(volunteer_offers__volunteer__username__icontains=q)
            ).distinct()

        cat_names = dict(IncidentCategory.objects.values_list('code', 'name'))
        results = []
        for e in qs[:100]:
            team = [{
                'offer_id': str(o.id),
                'volunteer_id': str(o.volunteer_id),
                'name': o.volunteer.get_full_name() or o.volunteer.username,
                'phone': o.volunteer.phone_number,
                'is_lead': o.is_lead,
                'team_role': o.team_role,
            } for o in getattr(e, 'confirmed_team', [])]
            results.append({
                'id': str(e.id),
                'tracking_id': e.tracking_id,
                'assignment_id': f"#ASN-{str(e.tracking_id).removeprefix('EMG-')}",
                'title': e.title,
                'emergency_type_display': cat_names.get(e.emergency_type, e.emergency_type),
                'severity': e.severity,
                'severity_display': e.get_severity_display(),
                'status': e.status,
                'status_display': e.get_status_display(),
                'address': e.address,
                'landmark': e.landmark,
                'completion_requested_at': e.completion_requested_at,
                'created_at': e.created_at,
                'updated_at': e.updated_at,
                'team': team,
            })

        return Response({'counts': counts, 'count': len(results), 'results': results}, status=status.HTTP_200_OK)


class AdminLiveMonitoringView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        active_statuses = [
            EmergencyStatus.REPORTED,
            EmergencyStatus.VERIFIED,
            EmergencyStatus.ACKNOWLEDGED,
            EmergencyStatus.ASSIGNED,
            EmergencyStatus.IN_PROGRESS,
        ]
        confirmed_qs = VolunteerOffer.objects.filter(
            status=VolunteerOffer.Status.CONFIRMED
        ).select_related('volunteer').order_by('-is_lead', 'decided_at')

        active_qs = EmergencyRequest.objects.filter(
            status__in=active_statuses
        ).prefetch_related(
            Prefetch('volunteer_offers', queryset=confirmed_qs, to_attr='confirmed_team')
        ).order_by('-updated_at')

        User = get_user_model()
        fresh_after = timezone.now() - timedelta(seconds=CallRing.RING_SECONDS)

        summary = {
            'active_total': active_qs.count(),
            'critical_active': active_qs.filter(severity='CRITICAL').count(),
            'unassigned': active_qs.filter(status__in=PENDING_OFFER_STATUSES).count(),
            'in_progress': active_qs.filter(status=EmergencyStatus.IN_PROGRESS).count(),
            'available_volunteers': User.objects.filter(
                role=UserRole.VOLUNTEER, is_verified=True, is_active=True, is_available=True
            ).count(),
            'active_calls': CallRing.objects.filter(created_at__gte=fresh_after, ended_at__isnull=True).count(),
        }

        cat_names = dict(IncidentCategory.objects.values_list('code', 'name'))
        incidents = []
        for e in active_qs[:100]:
            team = [o.volunteer.get_full_name() or o.volunteer.username for o in getattr(e, 'confirmed_team', [])]
            incidents.append({
                'id': str(e.id),
                'tracking_id': e.tracking_id,
                'title': e.title,
                'emergency_type_display': cat_names.get(e.emergency_type, e.emergency_type),
                'severity': e.severity,
                'severity_display': e.get_severity_display(),
                'status': e.status,
                'status_display': e.get_status_display(),
                'address': e.address,
                'landmark': e.landmark,
                'latitude': e.latitude,
                'longitude': e.longitude,
                'affected_people_count': e.affected_people_count,
                'completion_requested_at': e.completion_requested_at,
                'updated_at': e.updated_at,
                'team': team,
            })

        recent_updates = [{
            'id': str(u.id),
            'emergency_id': str(u.emergency_id),
            'tracking_id': u.emergency.tracking_id,
            'status': u.status,
            'notes': u.notes,
            'updated_by_name': (u.updated_by.get_full_name() or u.updated_by.username) if u.updated_by else 'System',
            'created_at': u.created_at,
        } for u in EmergencyStatusUpdate.objects.select_related('emergency', 'updated_by').order_by('-created_at')[:15]]

        return Response({
            'summary': summary,
            'incidents': incidents,
            'recent_updates': recent_updates,
        }, status=status.HTTP_200_OK)


class AdminFeedbackListView(APIView):
    """Reporters' feedback on finished requests, for the Admin's "Complaints & Feedback" page.

    GET /emergencies/admin/feedback/?rating=<1-5>&q=<text>
      summary  : totals over ALL feedback (so the cards do not change when you filter the list)
      results  : the matching feedback, newest first
    """
    permission_classes = [IsAdminRole]

    def get(self, request):
        base = EmergencyFeedback.objects.select_related('emergency', 'reporter').order_by('-created_at')

        # ---- summary cards (always over everything) ----
        total = base.count()
        avg = base.aggregate(a=Avg('rating'))['a']
        answered_helpful = base.exclude(response_helpful__isnull=True)
        answered_courteous = base.exclude(responders_courteous='')
        by_rating = {r: 0 for r in range(1, 6)}
        for row in base.values('rating').annotate(n=Count('id')):
            by_rating[row['rating']] = row['n']

        def pct(part, whole):
            return round(100 * part / whole) if whole else None

        summary = {
            'total': total,
            'average': round(avg, 1) if avg is not None else None,
            'helpful_pct': pct(answered_helpful.filter(response_helpful=True).count(), answered_helpful.count()),
            'courteous_pct': pct(answered_courteous.filter(responders_courteous='YES').count(), answered_courteous.count()),
            'low_ratings': by_rating[1] + by_rating[2],
            'distribution': by_rating,
        }

        # ---- filtered list ----
        qs = base
        rating = request.query_params.get('rating')
        if rating and rating.isdigit() and 1 <= int(rating) <= 5:
            qs = qs.filter(rating=int(rating))
        elif (rating or '').upper() == 'LOW':
            qs = qs.filter(rating__lte=2)
        q = (request.query_params.get('q') or '').strip()
        if q:
            qs = qs.filter(Q(emergency__tracking_id__icontains=q.lstrip('#')) | Q(comment__icontains=q)
                           | Q(reporter__first_name__icontains=q) | Q(reporter__last_name__icontains=q))

        rows = list(qs[:200])
        team_by_emergency = {}
        for offer in VolunteerOffer.objects.filter(
            emergency_id__in=[f.emergency_id for f in rows], status=VolunteerOffer.Status.CONFIRMED,
        ).select_related('volunteer').order_by('-is_lead'):
            v = offer.volunteer
            team_by_emergency.setdefault(offer.emergency_id, []).append((v.get_full_name() or v.username))

        return Response({
            'summary': summary,
            'results': [
                {
                    'id': str(f.id),
                    'emergency_id': str(f.emergency_id),
                    'tracking_id': f.emergency.tracking_id,
                    'title': f.emergency.title,
                    'rating': f.rating,
                    'response_helpful': f.response_helpful,
                    'responders_courteous': f.responders_courteous,
                    'comment': f.comment,
                    'created_at': f.created_at,
                    'reporter_name': (f.reporter.get_full_name() or f.reporter.username) if f.reporter else 'Deleted user',
                    'volunteers': team_by_emergency.get(f.emergency_id, []),
                }
                for f in rows
            ],
        }, status=status.HTTP_200_OK)
