from django.contrib.gis import admin

from .models import Route, RoutePhoto, Waypoint


@admin.register(Route)
class RouteAdmin(admin.GISModelAdmin):
    list_display = (
        "title",
        "user",
        "activity_type",
        "difficulty",
        "distance_km",
        "elevation_gain_m",
        "created_at",
    )
    list_filter = ("activity_type", "difficulty", "is_public")
    search_fields = ("title", "description")


@admin.register(Waypoint)
class WaypointAdmin(admin.GISModelAdmin):
    list_display = ("name", "route")


@admin.register(RoutePhoto)
class RoutePhotoAdmin(admin.GISModelAdmin):
    list_display = ("route", "user", "created_at")
