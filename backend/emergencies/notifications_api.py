"""
In-app Notification REST endpoints for all logged-in roles (Admin, Volunteer, Citizen).

  GET  /api/emergencies/notifications/?q=&event_type=&status=unread|read&page=&page_size=
  GET  /api/emergencies/notifications/unread-count/
  POST /api/emergencies/notifications/<uuid:pk>/read/
  POST /api/emergencies/notifications/read-all/
"""
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .admin_api import _paginate
from .models import Notification
from .notifications import serialize_notification


class NotificationListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        base = Notification.objects.filter(recipient=request.user).select_related('emergency')
        unread_count = base.filter(is_read=False).count()

        qs = base
        event_type = (request.query_params.get('event_type') or '').strip().upper()
        if event_type:
            qs = qs.filter(event_type=event_type)

        st = (request.query_params.get('status') or '').strip().lower()
        if st == 'unread':
            qs = qs.filter(is_read=False)
        elif st == 'read':
            qs = qs.filter(is_read=True)

        q = (request.query_params.get('q') or '').strip()
        if q:
            q_id = q.lstrip('#')
            qs = qs.filter(
                Q(title__icontains=q)
                | Q(message__icontains=q)
                | Q(tracking_id__icontains=q_id)
            )

        rows, meta = _paginate(qs.order_by('-created_at'), request, default_size=15, max_size=50)
        return Response({
            **meta,
            'unread_count': unread_count,
            'event_types': [{'code': code, 'label': label} for code, label in Notification.EventType.choices],
            'results': [serialize_notification(n) for n in rows],
        }, status=status.HTTP_200_OK)


class NotificationUnreadCountView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        count = Notification.objects.filter(recipient=request.user, is_read=False).count()
        return Response({'unread_count': count}, status=status.HTTP_200_OK)


class NotificationMarkReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        notif = get_object_or_404(Notification, pk=pk, recipient=request.user)
        if not notif.is_read:
            notif.is_read = True
            notif.read_at = timezone.now()
            notif.save(update_fields=['is_read', 'read_at'])
        unread_count = Notification.objects.filter(recipient=request.user, is_read=False).count()
        return Response({'id': str(notif.id), 'is_read': True, 'unread_count': unread_count}, status=status.HTTP_200_OK)


class NotificationMarkAllReadView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        now = timezone.now()
        updated = Notification.objects.filter(recipient=request.user, is_read=False).update(is_read=True, read_at=now)
        return Response({'updated': updated, 'unread_count': 0}, status=status.HTTP_200_OK)
