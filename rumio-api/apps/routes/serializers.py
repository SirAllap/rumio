from django.core.files.base import ContentFile
from rest_framework import serializers
from rest_framework_gis.fields import GeometryField

from core.difficulty import calculate_difficulty
from core.gpx import GPXParseError, parse_gpx
from core.thumbnail import render_track_thumbnail

from .models import Route, RoutePhoto, Waypoint


def attach_track_thumbnail(route, coords):
    """Render and save a track thumbnail onto a route (best-effort)."""
    png = render_track_thumbnail(coords)
    if png:
        route.thumbnail.save(f"route-{route.pk}.png", ContentFile(png), save=True)


class DefaultTrueBooleanField(serializers.BooleanField):
    """BooleanField that defaults to True when omitted.

    DRF treats a boolean missing from multipart/form data as False
    (``default_empty_html``). For ``is_public`` we want the opposite: a route
    is public unless the client explicitly opts out.
    """

    default_empty_html = True


class WaypointSerializer(serializers.ModelSerializer):
    point = GeometryField()

    class Meta:
        model = Waypoint
        fields = ("id", "name", "description", "point", "photo")


class RoutePhotoSerializer(serializers.ModelSerializer):
    point = GeometryField(required=False, allow_null=True)
    user = serializers.ReadOnlyField(source="user.username")

    class Meta:
        model = RoutePhoto
        fields = ("id", "photo", "point", "user", "created_at")


class RouteListSerializer(serializers.ModelSerializer):
    """Lightweight serializer for list endpoints."""

    user = serializers.ReadOnlyField(source="user.username")
    start_point = GeometryField(read_only=True)
    likes_count = serializers.IntegerField(source="likes.count", read_only=True)

    class Meta:
        model = Route
        fields = (
            "id",
            "title",
            "user",
            "activity_type",
            "difficulty",
            "distance_km",
            "elevation_gain_m",
            "duration_min",
            "thumbnail",
            "start_point",
            "likes_count",
            "created_at",
        )


class RouteDetailSerializer(serializers.ModelSerializer):
    user = serializers.ReadOnlyField(source="user.username")
    path = GeometryField(read_only=True)
    start_point = GeometryField(read_only=True)
    bbox = GeometryField(read_only=True)
    waypoints = WaypointSerializer(many=True, read_only=True)
    photos = RoutePhotoSerializer(many=True, read_only=True)
    likes_count = serializers.IntegerField(source="likes.count", read_only=True)
    comments_count = serializers.IntegerField(
        source="comments.count", read_only=True
    )
    is_liked = serializers.SerializerMethodField()

    class Meta:
        model = Route
        fields = (
            "id",
            "title",
            "description",
            "user",
            "activity_type",
            "difficulty",
            "distance_km",
            "elevation_gain_m",
            "duration_min",
            "elevation_profile",
            "gpx_file",
            "thumbnail",
            "is_public",
            "path",
            "start_point",
            "bbox",
            "waypoints",
            "photos",
            "likes_count",
            "comments_count",
            "is_liked",
            "created_at",
        )

    def get_is_liked(self, obj) -> bool:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return obj.likes.filter(user=request.user).exists()


class RouteCreateSerializer(serializers.ModelSerializer):
    """Create a route from an uploaded GPX file.

    Metrics and geometries are computed server-side from the GPX; the client
    only provides metadata (title, description, activity_type, ...).
    """

    is_public = DefaultTrueBooleanField(required=False, default=True)

    class Meta:
        model = Route
        fields = (
            "id",
            "title",
            "description",
            "activity_type",
            "gpx_file",
            "thumbnail",
            "is_public",
        )

    def create(self, validated_data):
        gpx_file = validated_data["gpx_file"]
        try:
            parsed = parse_gpx(gpx_file)
        except GPXParseError as exc:
            raise serializers.ValidationError({"gpx_file": str(exc)})
        # Reset the file pointer so Django can persist the original upload.
        gpx_file.seek(0)

        difficulty = calculate_difficulty(
            parsed.elevation_gain_m, parsed.distance_km
        )

        route = Route.objects.create(
            user=self.context["request"].user,
            distance_km=parsed.distance_km,
            elevation_gain_m=parsed.elevation_gain_m,
            duration_min=parsed.duration_min,
            difficulty=difficulty,
            elevation_profile=parsed.elevation_profile,
            path=parsed.path,
            start_point=parsed.start_point,
            bbox=parsed.bbox,
            **validated_data,
        )
        # Auto-generate a track thumbnail when the user didn't upload one.
        if not route.thumbnail:
            attach_track_thumbnail(route, list(parsed.path.coords))
        return route
