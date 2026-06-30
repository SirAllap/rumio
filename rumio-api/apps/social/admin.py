from django.contrib import admin

from .models import (
    Comment,
    ContentReport,
    Download,
    Follow,
    Like,
    Saved,
    UserBlock,
)

admin.site.register(Like)
admin.site.register(Comment)
admin.site.register(Follow)
admin.site.register(Download)
admin.site.register(Saved)


@admin.register(ContentReport)
class ContentReportAdmin(admin.ModelAdmin):
    """Moderator review queue for flagged content."""

    list_display = ("id", "reason", "status", "content_type", "object_id", "reporter", "created_at")
    list_filter = ("status", "reason", "content_type", "created_at")
    search_fields = ("reporter__username", "note")
    list_editable = ("status",)
    readonly_fields = ("reporter", "content_type", "object_id", "reason", "note", "created_at")


@admin.register(UserBlock)
class UserBlockAdmin(admin.ModelAdmin):
    list_display = ("blocker", "blocked", "created_at")
    search_fields = ("blocker__username", "blocked__username")
