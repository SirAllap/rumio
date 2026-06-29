from django.conf import settings
from rest_framework import serializers
from rest_framework_gis.fields import GeometryField

from .models import TrackingSession, TrackPing

# Cap pings returned to a watcher so a long session can't balloon the payload.
# ~83 min at 1 fix/sec; plenty for an MVP, and we keep the most recent ones.
MAX_PINGS_RETURNED = 5000


class TrackPingSerializer(serializers.ModelSerializer):
    point = GeometryField(read_only=True)

    class Meta:
        model = TrackPing
        fields = ("point", "altitude", "created_at")


class TrackingSessionSerializer(serializers.ModelSerializer):
    """Public, read-by-token view of a live session. Exposes only the owner's
    display name/username — no email or other PII."""

    owner = serializers.CharField(source="user.username", read_only=True)
    owner_name = serializers.CharField(source="user.name", read_only=True)
    is_active = serializers.BooleanField(read_only=True)
    share_url = serializers.SerializerMethodField()
    pings = serializers.SerializerMethodField()

    class Meta:
        model = TrackingSession
        fields = (
            "token",
            "title",
            "owner",
            "owner_name",
            "started_at",
            "updated_at",
            "ended_at",
            "is_active",
            "share_url",
            "pings",
        )

    def get_share_url(self, obj) -> str:
        return f"{settings.TRACKING_SHARE_BASE_URL}/track/{obj.token}"

    def get_pings(self, obj):
        # Keep the most recent fixes (so the current position is always present),
        # then return them in chronological order for drawing the path.
        recent = list(obj.pings.order_by("-created_at")[:MAX_PINGS_RETURNED])
        recent.reverse()
        return TrackPingSerializer(recent, many=True).data


class TrackingSessionCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = TrackingSession
        fields = ("title",)


class PingInputSerializer(serializers.Serializer):
    lng = serializers.FloatField(min_value=-180, max_value=180)
    lat = serializers.FloatField(min_value=-90, max_value=90)
    altitude = serializers.FloatField(required=False, allow_null=True)
