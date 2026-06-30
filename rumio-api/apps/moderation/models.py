"""Moderation audit log.

Every moderation mutation (hide, restore, photo removal, report resolution, user
suspension, purge) writes exactly one immutable ``ModerationAction`` row recording
who did what, to what, and why. This is the backbone of the anti-abuse design: a
rogue or mistaken moderator is always attributable and (for soft actions)
reversible. There is no API to edit or delete these rows.
"""

from django.conf import settings
from django.contrib.contenttypes.fields import GenericForeignKey
from django.contrib.contenttypes.models import ContentType
from django.db import models


class ModerationAction(models.Model):
    class Action(models.TextChoices):
        HIDE = "hide", "Hid content"
        UNHIDE = "unhide", "Restored content"
        REMOVE_PHOTO = "remove_photo", "Removed photo"
        RESOLVE_REPORT = "resolve_report", "Resolved report"
        DISMISS_REPORT = "dismiss_report", "Dismissed report"
        SUSPEND_USER = "suspend_user", "Suspended user"
        REINSTATE_USER = "reinstate_user", "Reinstated user"
        PURGE = "purge", "Purged content"

    # SET_NULL: keep the audit row even if the moderator account is later removed.
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="moderation_actions",
    )
    action = models.CharField(max_length=20, choices=Action.choices)
    # Generic target. Nullable + a text snapshot so the log survives a purge that
    # deletes the underlying row.
    content_type = models.ForeignKey(
        ContentType, on_delete=models.SET_NULL, null=True, blank=True
    )
    object_id = models.PositiveIntegerField(null=True, blank=True)
    target = GenericForeignKey("content_type", "object_id")
    target_repr = models.CharField(max_length=255, blank=True)
    reason = models.TextField(blank=True)
    report = models.ForeignKey(
        "social.ContentReport",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="actions",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["-created_at"], name="mod_action_created_idx")]

    def __str__(self):
        actor = self.actor.username if self.actor else "system"
        return f"{actor} {self.action} {self.target_repr}"
