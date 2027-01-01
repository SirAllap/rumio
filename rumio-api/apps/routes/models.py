from django.conf import settings
from django.contrib.gis.db import models as gis_models
from django.contrib.postgres.fields import ArrayField
from django.contrib.postgres.indexes import GinIndex
from django.db import models

from apps.moderation.mixins import Moderatable
from core.difficulty import DIFFICULTY_CHOICES
from core.provinces import province_for_point


class ActivityType(models.TextChoices):
    HIKING = "hiking", "Hiking"
    CYCLING = "cycling", "Cycling"
    TRAIL_RUNNING = "trail_running", "Trail running"
    MOUNTAIN_BIKING = "mountain_biking", "Mountain biking"
    WALKING = "walking", "Walking"


class RouteType(models.TextChoices):
    LOOP = "loop", "Loop"
    OUT_AND_BACK = "out_and_back", "Out & back"
    POINT_TO_POINT = "point_to_point", "Point to point"


# Curated feature/accessibility tags (slug → label), AllTrails-style.
ROUTE_TAGS = {
    "dog_friendly": "Dog-friendly",
    "kid_friendly": "Kid-friendly",
    "wheelchair": "Wheelchair-friendly",
    "paved": "Paved",
    "forest": "Forest",
    "waterfall": "Waterfall",
    "lake": "Lake",
    "river": "River",
    "coastal": "Coastal",
    "mountain": "Mountain",
    "scenic": "Scenic views",
    "wildlife": "Wildlife",
    "historic": "Historic",
    "camping": "Camping",
    "swimming": "Swimming",
    "no_shade": "No shade",
}


class Route(Moderatable):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="routes",
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    activity_type = models.CharField(
        max_length=20,
        choices=ActivityType.choices,
        default=ActivityType.HIKING,
    )
    difficulty = models.CharField(
        max_length=10, choices=DIFFICULTY_CHOICES, blank=True
    )
    # Loop / out-and-back / point-to-point, classified from the geometry.
    route_type = models.CharField(
        max_length=20, choices=RouteType.choices, blank=True
    )
    # Autonomous community slug (core.regions), derived from the start point so
    # "Andalucía" / "Madrid" searches are exact. Blank when outside Spain.
    region = models.CharField(max_length=40, blank=True, db_index=True, default="")
    # Province slug (core.provinces, Andalucía for now), from the start point:
    # lets people list "routes in Sevilla / Málaga / Cádiz". Filled on save.
    province = models.CharField(max_length=40, blank=True, db_index=True, default="")
    # Curated "emblematic routes" (e.g. the best-known trails of Andalucía):
    # set by the import_featured_routes command. Null = not featured; lower
    # numbers show first.
    featured_rank = models.PositiveSmallIntegerField(null=True, blank=True, db_index=True)
    # Short Spanish blurb shown with a featured route.
    featured_blurb = models.TextField(blank=True, default="")
    # Curated feature/accessibility tag slugs (see ROUTE_TAGS).
    tags = ArrayField(
        models.CharField(max_length=30), default=list, blank=True
    )

    # Metrics computed from the GPX on upload.
    distance_km = models.FloatField(default=0)
    elevation_gain_m = models.FloatField(default=0)
    duration_min = models.PositiveIntegerField(default=0)

    gpx_file = models.FileField(upload_to="gpx/")
    thumbnail = models.ImageField(upload_to="thumbnails/", blank=True, null=True)
    is_public = models.BooleanField(default=True)

    # Elevation chart series: [[cumulative_km, elevation_m], ...].
    elevation_profile = models.JSONField(default=list, blank=True)

    # Geometries (SRID 4326).
    path = gis_models.LineStringField(srid=4326)
    start_point = gis_models.PointField(srid=4326, db_index=True)
    bbox = gis_models.PolygonField(srid=4326)

    # For dogs (core/dogs.py), from OpenStreetMap: the summary the app shows and
    # the flags Explore filters on. Null until the route has been checked.
    dog_info = models.JSONField(default=dict, blank=True)
    dog_checked_at = models.DateTimeField(null=True, blank=True, db_index=True)
    dog_water = models.BooleanField(null=True, blank=True)
    dog_shade = models.BooleanField(null=True, blank=True)
    dog_blockers = models.PositiveSmallIntegerField(null=True, blank=True)
    dog_banned = models.BooleanField(null=True, blank=True)

    # Closest public car park to the start (core/parking.py): {} when
    # OpenStreetMap has none nearby. Null date = not checked yet.
    parking = models.JSONField(default=dict, blank=True)
    parking_checked_at = models.DateTimeField(null=True, blank=True, db_index=True)

    # A hand-written guide, like a good hiking blog's (core/data/route_guides.json): summary,
    # where to start and park, the walk in stages, warnings, practical facts,
    # photos (Google place ids, fetched live by the app) and its sources.
    guide = models.JSONField(default=dict, blank=True)
    # Variants of the same walk (out-and-back / loop…): the variants point to
    # the main one, which is the most popular. Only the main one is listed.
    variant_of = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="variants"
    )
    variant_label = models.CharField(max_length=60, blank=True, default="")
    # Exactly the same walk as another route (an import of one somebody already
    # had…): still opens from links, saved and done lists, but only the other
    # one is listed. Set by the link_duplicates command.
    duplicate_of = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="duplicates"
    )

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            # Array containment (tags__contains=[...]) can only use an index
            # with a GIN index on the column.
            GinIndex(fields=["tags"], name="route_tags_gin"),
            # The primary feed/list filters is_public and orders -created_at.
            models.Index(
                fields=["is_public", "-created_at"], name="route_pub_created_idx"
            ),
        ]

    def __str__(self):
        return self.title

    def save(self, *args, **kwargs):
        if not self.province and self.start_point is not None:
            self.province = province_for_point(self.start_point.x, self.start_point.y)
            update_fields = kwargs.get("update_fields")
            if update_fields is not None and self.province:
                kwargs["update_fields"] = {*update_fields, "province"}
        super().save(*args, **kwargs)


class Waypoint(models.Model):
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, related_name="waypoints"
    )
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    point = gis_models.PointField(srid=4326)
    photo = models.ImageField(upload_to="waypoints/", blank=True, null=True)
    # Photos of this point found on the internet (core/poi_photos.py): free
    # Wikimedia Commons photos with author and licence, and the Google place id
    # when the point is a real named place (the app fetches its photos live).
    web_photos = models.JSONField(default=list, blank=True)
    google_place_id = models.CharField(max_length=300, blank=True)
    photos_checked_at = models.DateTimeField(null=True, blank=True, db_index=True)

    def __str__(self):
        return self.name


class RoutePhoto(Moderatable):
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, related_name="photos"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="route_photos",
    )
    photo = models.ImageField(upload_to="route_photos/")
    point = gis_models.PointField(srid=4326, blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
