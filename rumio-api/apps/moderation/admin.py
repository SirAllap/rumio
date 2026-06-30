from django.contrib import admin

from .models import ModerationAction


@admin.register(ModerationAction)
class ModerationActionAdmin(admin.ModelAdmin):
    """Read-only audit log of moderation actions."""

    list_display = ("id", "created_at", "actor", "action", "target_repr")
    list_filter = ("action", "created_at")
    search_fields = ("actor__username", "target_repr", "reason")
    readonly_fields = (
        "actor",
        "action",
        "content_type",
        "object_id",
        "target_repr",
        "reason",
        "report",
        "created_at",
    )

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False
