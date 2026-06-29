import secrets

from django.conf import settings
from django.contrib.gis.db import models as gis_models
from django.db import models


def generate_token() -> str:
    """Unguessable, URL-safe share token for a live session."""
    return secrets.token_urlsafe(16)


class TrackingSession(models.Model):
    """A live-location share. The owner posts pings while active; anyone holding
    the ``token`` can watch the track (read-only) until it ends."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="tracking_sessions",
    )
    token = models.CharField(
        max_length=64, unique=True, default=generate_token, editable=False, db_index=True
    )
    title = models.CharField(max_length=200, blank=True)
    started_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-started_at"]

    @property
    def is_active(self) -> bool:
        return self.ended_at is None

    def __str__(self) -> str:
        return f"{self.user.username} · {self.token}"


class TrackPing(models.Model):
    """A single GPS fix appended to a live session."""

    session = models.ForeignKey(
        TrackingSession, on_delete=models.CASCADE, related_name="pings"
    )
    point = gis_models.PointField(srid=4326)
    altitude = models.FloatField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
