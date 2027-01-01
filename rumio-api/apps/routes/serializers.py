from django.conf import settings
from django.contrib.gis.geos import Point
from django.core.files.base import ContentFile
from django.db.models import Avg
from django.utils import timezone
from rest_framework import serializers
from rest_framework_gis.fields import GeometryField

from core.difficulty import calculate_difficulty
from core.dogs import official_ban
from core.elevation import lookup_elevations
from core.geo import classify_route_type, metrics_from_coords
from core.gpx import GPXParseError, build_gpx_track, parse_gpx
from core.poi_photos import distance_m
from core.regions import region_for_point
from core.thumbnail import render_track_thumbnail, validate_image_size
from core.times import estimate_minutes, is_estimate

from .models import ROUTE_TAGS, Route, RoutePhoto, Waypoint


def validate_tag_slugs(value):
    """Reject unknown tag slugs; de-duplicate and cap the list."""
    invalid = [t for t in value if t not in ROUTE_TAGS]
    if invalid:
        raise serializers.ValidationError(
            f"Unknown tags: {', '.join(invalid)}"
        )
    return list(dict.fromkeys(value))[:8]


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
    photos = serializers.SerializerMethodField()

    class Meta:
        model = Waypoint
        fields = ("id", "name", "description", "point", "photo", "photos", "google_place_id")
        read_only_fields = ("google_place_id",)

    def get_photos(self, obj):
        """Photos of this point: walkers' own first, then free ones from the web.

        Community photos come from ``context["nearby_photos"]`` (the view matches
        the route's geotagged photos to each point once, see poi_community_photos).
        """
        nearby = (self.context.get("nearby_photos") or {}).get(obj.id, [])
        return [*nearby, *(obj.web_photos or [])]


class RoutePhotoSerializer(serializers.ModelSerializer):
    point = GeometryField(required=False, allow_null=True)
    user = serializers.ReadOnlyField(source="user.username")

    class Meta:
        model = RoutePhoto
        fields = ("id", "photo", "point", "user", "created_at")

    def validate_photo(self, value):
        return validate_image_size(value)


def mark_official_ban(route, coords) -> None:
    """Flag a new route that follows an official trail closed to dogs."""
    ban = official_ban(coords)
    if ban:
        route.dog_banned = True
        route.dog_info = {**(route.dog_info or {}), "official_ban": ban}
        route.save(update_fields=["dog_banned", "dog_info"])


class RouteListSerializer(serializers.ModelSerializer):
    # Curated by import_featured_routes only; never client-editable.
    featured_rank = serializers.IntegerField(read_only=True)
    featured_blurb = serializers.CharField(read_only=True)
    """Lightweight serializer for list endpoints."""

    user = serializers.ReadOnlyField(source="user.username")
    start_point = GeometryField(read_only=True)
    likes_count = serializers.SerializerMethodField()
    rating_avg = serializers.SerializerMethodField()
    rating_count = serializers.SerializerMethodField()

    def get_likes_count(self, obj) -> int:
        # Prefer an annotated count (avoids an N+1 on list endpoints).
        annotated = getattr(obj, "likes_total", None)
        return annotated if annotated is not None else obj.likes.count()

    def get_rating_avg(self, obj) -> float | None:
        avg = getattr(obj, "rating_avg", None)
        return round(avg, 1) if avg is not None else None

    def get_rating_count(self, obj) -> int:
        annotated = getattr(obj, "rating_count", None)
        return annotated if annotated is not None else obj.reviews.count()

    duration_estimated = serializers.SerializerMethodField()

    def get_duration_estimated(self, obj) -> bool:
        return is_estimate(obj.duration_min, obj.distance_km, obj.elevation_gain_m, obj.activity_type)

    dogs = serializers.SerializerMethodField()

    def get_dogs(self, obj) -> dict | None:
        """Dog facts for the card (null until the route has been checked)."""
        if obj.dog_checked_at is None and not obj.dog_banned:
            return None
        info = obj.dog_info or {}
        return {
            "water": obj.dog_water,
            "shade": obj.dog_shade,
            "blockers": obj.dog_blockers,
            "banned": obj.dog_banned,
            "pasture": bool(info.get("pasture")),
            "pine": bool(info.get("pine")),
            "official_ban": info.get("official_ban"),
        }

    class Meta:
        model = Route
        fields = (
            "id",
            "title",
            "user",
            "activity_type",
            "difficulty",
            "route_type",
            "region",
            "province",
            "featured_rank",
            "featured_blurb",
            "tags",
            "distance_km",
            "elevation_gain_m",
            "duration_min",
            "duration_estimated",
            "thumbnail",
            "start_point",
            "likes_count",
            "rating_avg",
            "rating_count",
            "dogs",
            "created_at",
        )


class CompletedRouteSerializer(RouteListSerializer):
    """A route in someone's logbook: the list item plus the day it was walked."""

    completed_on = serializers.DateField(read_only=True)

    class Meta(RouteListSerializer.Meta):
        fields = (*RouteListSerializer.Meta.fields, "completed_on")


class DogInfoSerializer(serializers.Serializer):
    """Dog facts a phone worked out for a route (same shape as core/dogs.py)."""

    water_km = serializers.ListField(child=serializers.FloatField(min_value=0, max_value=500), max_length=200)
    river_km = serializers.FloatField(min_value=0, max_value=500)
    longest_dry_km = serializers.FloatField(min_value=0, max_value=500, allow_null=True)
    shade = serializers.BooleanField()
    pine = serializers.BooleanField()
    pasture = serializers.BooleanField()
    carry = serializers.IntegerField(min_value=0, max_value=200)
    cliffs = serializers.IntegerField(min_value=0, max_value=200)
    roads = serializers.IntegerField(min_value=0, max_value=200)
    banned = serializers.BooleanField()
    dog_no = serializers.BooleanField(required=False, default=False)
    area = serializers.CharField(max_length=200, allow_null=True, allow_blank=True, required=False)


class RouteDetailSerializer(serializers.ModelSerializer):
    # Curated by import_featured_routes only; never client-editable.
    featured_rank = serializers.IntegerField(read_only=True)
    featured_blurb = serializers.CharField(read_only=True)
    user = serializers.ReadOnlyField(source="user.username")
    # Derived from the start point on creation; never client-editable.
    region = serializers.CharField(read_only=True)
    province = serializers.CharField(read_only=True)
    duration_estimated = serializers.SerializerMethodField()
    parking = serializers.JSONField(read_only=True)
    path = GeometryField(read_only=True)
    start_point = GeometryField(read_only=True)
    bbox = GeometryField(read_only=True)
    waypoints = WaypointSerializer(many=True, read_only=True)
    photos = RoutePhotoSerializer(many=True, read_only=True)
    likes_count = serializers.SerializerMethodField()
    comments_count = serializers.SerializerMethodField()
    is_liked = serializers.SerializerMethodField()
    is_saved = serializers.SerializerMethodField()
    reviews_count = serializers.SerializerMethodField()
    rating_avg = serializers.SerializerMethodField()
    my_rating = serializers.SerializerMethodField()
    latest_condition = serializers.SerializerMethodField()
    is_completed = serializers.SerializerMethodField()
    completions_count = serializers.SerializerMethodField()
    variant_label = serializers.CharField(read_only=True)
    guide = serializers.SerializerMethodField()
    variants = serializers.SerializerMethodField()
    crowd = serializers.SerializerMethodField()
    dogs = serializers.SerializerMethodField()

    def get_duration_estimated(self, obj) -> bool:
        return is_estimate(obj.duration_min, obj.distance_km, obj.elevation_gain_m, obj.activity_type)

    def get_dogs(self, obj) -> dict | None:
        """Dog facts for the route page: the card flags plus the details behind them.

        Null until the route has been checked against OpenStreetMap.
        """
        if obj.dog_checked_at is None and not obj.dog_banned:
            return None
        info = obj.dog_info or {}
        return {
            "water": obj.dog_water,
            "shade": obj.dog_shade,
            "blockers": obj.dog_blockers,
            "banned": obj.dog_banned,
            "pasture": bool(info.get("pasture")),
            "pine": bool(info.get("pine")),
            "water_km": info.get("water_km") or [],
            "river_km": info.get("river_km") or 0,
            "longest_dry_km": info.get("longest_dry_km"),
            "carry": info.get("carry") or 0,
            "cliffs": info.get("cliffs") or 0,
            "roads": info.get("roads") or 0,
            "area": info.get("area") or None,
            "official_ban": info.get("official_ban"),
            "checked_at": obj.dog_checked_at.isoformat() if obj.dog_checked_at else None,
        }

    def get_guide(self, obj) -> dict:
        # Variants share their main route's guide unless they have their own.
        if obj.guide:
            return obj.guide
        return obj.variant_of.guide if obj.variant_of_id and obj.variant_of else {}

    def get_variants(self, obj) -> list:
        """The same walk done other ways (out-and-back, loop…), main one first."""
        main = obj.variant_of if obj.variant_of_id else obj
        group = [main, *main.variants.filter(is_public=True, is_hidden=False).order_by("id")]
        if len(group) < 2:
            return []
        return [
            {
                "id": r.id,
                "label": r.variant_label or r.get_route_type_display() or r.title,
                "route_type": r.route_type,
                "distance_km": r.distance_km,
                "elevation_gain_m": r.elevation_gain_m,
                "duration_min": r.duration_min,
                "popular": r.id == main.id,
            }
            for r in group
        ]

    def get_crowd(self, obj) -> dict:
        """What people who did it say: how long it took them and when they go."""
        rows = list(obj.completions.values_list("duration_min", "completed_on"))
        times = sorted(d for d, _ in rows if d)
        months = [0] * 12
        for _, day in rows:
            months[day.month - 1] += 1
        median = None
        if times:
            mid = len(times) // 2
            median = times[mid] if len(times) % 2 else round((times[mid - 1] + times[mid]) / 2)
        return {"count": len(rows), "timed": len(times), "median_min": median, "months": months}

    def get_likes_count(self, obj) -> int:
        # Reuse the viewset's annotate(likes_total=...) to avoid a COUNT query.
        annotated = getattr(obj, "likes_total", None)
        return annotated if annotated is not None else obj.likes.count()

    def get_reviews_count(self, obj) -> int:
        annotated = getattr(obj, "rating_count", None)
        return annotated if annotated is not None else obj.reviews.count()

    def get_comments_count(self, obj) -> int:
        annotated = getattr(obj, "comments_total", None)
        return annotated if annotated is not None else obj.comments.count()

    def get_completions_count(self, obj) -> int:
        annotated = getattr(obj, "completions_total", None)
        return annotated if annotated is not None else obj.completions.count()

    class Meta:
        model = Route
        fields = (
            "id",
            "title",
            "description",
            "user",
            "activity_type",
            "difficulty",
            "route_type",
            "region",
            "province",
            "featured_rank",
            "featured_blurb",
            "tags",
            "distance_km",
            "elevation_gain_m",
            "duration_min",
            "duration_estimated",
            "parking",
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
            "reviews_count",
            "rating_avg",
            "my_rating",
            "latest_condition",
            "is_completed",
            "completions_count",
            "guide",
            "variants",
            "crowd",
            "dogs",
            "variant_label",
            "is_liked",
            "is_saved",
            "created_at",
        )

    def get_latest_condition(self, obj):
        latest = obj.conditions.select_related("user").first()
        if not latest:
            return None
        return {
            "status": latest.status,
            "status_label": latest.get_status_display(),
            "note": latest.note,
            "user": latest.user.username,
            "created_at": latest.created_at,
        }

    def get_is_liked(self, obj) -> bool:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return obj.likes.filter(user=request.user).exists()

    def get_is_saved(self, obj) -> bool:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return obj.saves.filter(user=request.user).exists()

    def get_is_completed(self, obj) -> bool:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return obj.completions.filter(user=request.user).exists()

    def get_rating_avg(self, obj) -> float | None:
        avg = getattr(obj, "rating_avg", None)
        if avg is None:
            agg = obj.reviews.aggregate(a=Avg("rating"))["a"]
            avg = agg
        return round(avg, 1) if avg is not None else None

    def get_my_rating(self, obj) -> int | None:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        review = obj.reviews.filter(user=request.user).only("rating").first()
        return review.rating if review else None

    def validate_tags(self, value):
        return validate_tag_slugs(value)


class RouteCreateSerializer(serializers.ModelSerializer):
    """Create a route from either an uploaded GPX file or a drawn path.

    Provide exactly one of:
    - ``gpx_file``: a recorded ``.gpx`` (multipart upload), or
    - ``path``: a drawn route as a list of ``[lng, lat]`` coordinates (JSON).

    Metrics and geometries are computed server-side; the client only provides
    metadata (title, description, activity_type, ...).
    """

    is_public = DefaultTrueBooleanField(required=False, default=True)
    gpx_file = serializers.FileField(required=False)
    # Write-only drawn path: list of [lng, lat] pairs.
    path = serializers.ListField(
        child=serializers.ListField(
            child=serializers.FloatField(), min_length=2, max_length=2
        ),
        required=False,
        write_only=True,
        min_length=2,
    )

    class Meta:
        model = Route
        # `thumbnail` is intentionally not writable — it is generated
        # server-side from the track so it can be trusted.
        fields = (
            "id",
            "title",
            "description",
            "activity_type",
            "tags",
            "gpx_file",
            "path",
            "is_public",
        )

    def validate_tags(self, value):
        return validate_tag_slugs(value)

    def validate_gpx_file(self, value):
        if value and value.size > settings.MAX_GPX_UPLOAD_BYTES:
            mb = settings.MAX_GPX_UPLOAD_BYTES // (1024 * 1024)
            raise serializers.ValidationError(f"GPX file too large (max {mb} MB).")
        return value

    def validate_path(self, value):
        for pair in value:
            lng, lat = pair
            if not (-180 <= lng <= 180) or not (-90 <= lat <= 90):
                raise serializers.ValidationError(
                    "Coordinates must be valid [lng, lat] within world bounds."
                )
        return value

    def validate(self, attrs):
        if not attrs.get("gpx_file") and not attrs.get("path"):
            raise serializers.ValidationError(
                "Provide either a gpx_file or a drawn path."
            )
        if attrs.get("gpx_file") and attrs.get("path"):
            raise serializers.ValidationError(
                "Provide only one of gpx_file or path, not both."
            )
        return attrs

    def create(self, validated_data):
        drawn = validated_data.pop("path", None)
        if drawn is not None:
            return self._create_from_path(drawn, validated_data)
        return self._create_from_gpx(validated_data)

    @staticmethod
    def _check_min_distance(distance_km, field):
        """Reject near-zero recordings/drawings below the minimum length.

        ``field`` keys the error to the offending input (``gpx_file`` / ``path``)
        so clients surface it cleanly, mirroring the GPXParseError handling.
        """
        min_m = settings.MIN_ROUTE_DISTANCE_M
        if distance_km * 1000 < min_m:
            raise serializers.ValidationError(
                {field: f"Route is too short — it must cover at least {min_m} m."}
            )

    def _create_from_gpx(self, validated_data):
        gpx_file = validated_data["gpx_file"]
        try:
            parsed = parse_gpx(gpx_file)
        except GPXParseError as exc:
            raise serializers.ValidationError({"gpx_file": str(exc)}) from exc
        self._check_min_distance(parsed.distance_km, "gpx_file")
        # Reset the file pointer so Django can persist the original upload.
        gpx_file.seek(0)

        coords = list(parsed.path.coords)
        gpx_waypoints = parsed.waypoints
        # No text typed in: keep the one the file brings.
        if not (validated_data.get("description") or "").strip():
            validated_data["description"] = parsed.description
        # Many exported GPX files carry no altitude, which leaves 0 m of climb and
        # an empty profile. Fill it in from an elevation service, best-effort.
        if not parsed.elevation_profile and settings.ELEVATION_LOOKUP_ON_UPLOAD:
            elevations = lookup_elevations(coords)
            if elevations is not None:
                title = validated_data.get("title") or "Route"
                parsed = parse_gpx(build_gpx_track(title, coords, elevations))
        activity = validated_data.get("activity_type") or "hiking"
        minutes = (
            parsed.duration_min
            if parsed.timed
            else estimate_minutes(parsed.distance_km, parsed.elevation_gain_m, activity)
        )
        if not parsed.timed and (same := self._same_import(parsed, validated_data.get("title"))):
            return self._refresh_import(same, parsed, gpx_waypoints, validated_data, minutes)
        route = Route.objects.create(
            user=self.context["request"].user,
            difficulty=calculate_difficulty(parsed.elevation_gain_m, parsed.distance_km),
            route_type=classify_route_type(coords),
            region=region_for_point(*coords[0]),
            distance_km=parsed.distance_km,
            elevation_gain_m=parsed.elevation_gain_m,
            duration_min=minutes,
            elevation_profile=parsed.elevation_profile,
            path=parsed.path,
            start_point=parsed.start_point,
            bbox=parsed.bbox,
            **validated_data,
        )
        mark_official_ban(route, coords)
        Waypoint.objects.bulk_create(self._waypoint(route, w) for w in gpx_waypoints)
        if not route.thumbnail:
            attach_track_thumbnail(route, coords)
        return route

    @staticmethod
    def _waypoint(route, w) -> Waypoint:
        place, photos = w.get("google_place_id", ""), w.get("web_photos", [])
        return Waypoint(
            route=route,
            name=w["name"],
            description=w["description"],
            point=Point(w["lng"], w["lat"], srid=4326),
            google_place_id=place,
            web_photos=photos,
            # It brings its photos: no need for the nightly search.
            photos_checked_at=timezone.now() if place or photos else None,
        )

    def _same_import(self, parsed, title):
        """The user's own route made from an earlier version of this planned track."""
        for route in Route.objects.filter(user=self.context["request"].user, title=title):
            a, b = route.start_point, parsed.start_point
            if (
                abs(route.distance_km - parsed.distance_km) <= 0.02 * parsed.distance_km
                and distance_m(a.y, a.x, b.y, b.x) < 100
            ):
                return route
        return None

    def _refresh_import(self, route, parsed, points, data, minutes):
        """Importing a planned route again brings it up to date instead of copying it."""
        if data.get("description"):
            route.description = data["description"]
        if is_estimate(route.duration_min, route.distance_km, route.elevation_gain_m, route.activity_type):
            route.duration_min = minutes
        route.save(update_fields=["description", "duration_min"])
        old = {w.name: w for w in route.waypoints.all()}
        new = []
        for w in points:
            wp = self._waypoint(route, w)
            mine = old.get(wp.name)
            if mine is None:
                new.append(wp)
                continue
            # Points you added or photos you took stay as they are.
            mine.description = wp.description
            fields = ["description"]
            if wp.photos_checked_at:
                mine.google_place_id, mine.web_photos = wp.google_place_id, wp.web_photos
                mine.photos_checked_at = wp.photos_checked_at
                fields += ["google_place_id", "web_photos", "photos_checked_at"]
            mine.save(update_fields=fields)
        Waypoint.objects.bulk_create(new)
        return route

    def _create_from_path(self, drawn, validated_data):
        coords = [(float(lng), float(lat)) for lng, lat in drawn]
        try:
            m = metrics_from_coords(coords)
        except ValueError as exc:
            raise serializers.ValidationError({"path": str(exc)}) from exc

        self._check_min_distance(m["distance_km"], "path")

        # Drawn routes have no elevation data, so elevation_gain_m is always 0.
        # Asserting "easy" from absent elevation would mislabel even long/steep
        # routes — leave difficulty blank ("unknown") instead of false-easy.
        difficulty = ""
        if m.get("elevation_profile"):
            difficulty = calculate_difficulty(m["elevation_gain_m"], m["distance_km"])

        route = Route.objects.create(
            user=self.context["request"].user,
            difficulty=difficulty,
            route_type=classify_route_type(coords),
            region=region_for_point(*coords[0]),
            distance_km=m["distance_km"],
            elevation_gain_m=m["elevation_gain_m"],
            duration_min=estimate_minutes(
                m["distance_km"], m["elevation_gain_m"], validated_data.get("activity_type") or "hiking"
            ),
            elevation_profile=m["elevation_profile"],
            path=m["path"],
            start_point=m["start_point"],
            bbox=m["bbox"],
            **validated_data,
        )
        mark_official_ban(route, coords)
        if not route.thumbnail:
            attach_track_thumbnail(route, coords)
        return route
