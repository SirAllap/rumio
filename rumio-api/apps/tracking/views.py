from django.contrib.gis.geos import Point
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from core.permissions import IsPremium

from .models import TrackingSession, TrackPing
from .serializers import (
    PingInputSerializer,
    TrackingSessionCreateSerializer,
    TrackingSessionSerializer,
)


class TrackingSessionViewSet(viewsets.GenericViewSet):
    """Live-location sessions.

    - ``create`` / ``pings`` / ``stop`` are premium-only and owner-scoped.
    - ``retrieve`` is public (read by share token) so a watcher needs no account.
    """

    queryset = TrackingSession.objects.all()
    serializer_class = TrackingSessionSerializer
    lookup_field = "token"

    def get_permissions(self):
        if self.action == "retrieve":
            return [AllowAny()]
        return [IsAuthenticated(), IsPremium()]

    def _owned_session(self, request) -> TrackingSession:
        session = self.get_object()
        if session.user_id != request.user.id:
            raise PermissionDenied("This live session belongs to another user.")
        return session

    def create(self, request):
        serializer = TrackingSessionCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        session = TrackingSession.objects.create(
            user=request.user, **serializer.validated_data
        )
        out = TrackingSessionSerializer(session, context={"request": request})
        return Response(out.data, status=status.HTTP_201_CREATED)

    def retrieve(self, request, token=None):
        session = self.get_object()
        out = TrackingSessionSerializer(session, context={"request": request})
        return Response(out.data)

    @action(detail=True, methods=["post"])
    def pings(self, request, token=None):
        session = self._owned_session(request)
        if not session.is_active:
            return Response(
                {"detail": "This session has already ended."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if isinstance(request.data, list):
            raw_points = request.data
        else:
            raw_points = request.data.get("points") or [request.data]
        serializer = PingInputSerializer(data=raw_points, many=True)
        serializer.is_valid(raise_exception=True)
        TrackPing.objects.bulk_create(
            [
                TrackPing(
                    session=session,
                    point=Point(p["lng"], p["lat"], srid=4326),
                    altitude=p.get("altitude"),
                )
                for p in serializer.validated_data
            ]
        )
        # Bump updated_at so watchers can tell the session is still live.
        session.save(update_fields=["updated_at"])
        return Response(
            {"created": len(serializer.validated_data)},
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["post"])
    def stop(self, request, token=None):
        session = self._owned_session(request)
        if session.is_active:
            session.ended_at = timezone.now()
            session.save(update_fields=["ended_at", "updated_at"])
        out = TrackingSessionSerializer(session, context={"request": request})
        return Response(out.data)
