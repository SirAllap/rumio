from django.contrib import admin

from .models import TrackingSession


@admin.register(TrackingSession)
class TrackingSessionAdmin(admin.ModelAdmin):
    list_display = ("token", "user", "title", "started_at", "ended_at")
    search_fields = ("token", "user__username")
    list_filter = ("ended_at",)
