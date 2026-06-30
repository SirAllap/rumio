"""Reusable soft-moderation behaviour for user-generated content.

Mixing ``Moderatable`` into a model adds the columns a moderator needs to take
content down WITHOUT deleting the row: ``is_hidden`` (excluded from every public
query), plus who/when/why for the audit trail. Hides are fully reversible — the
single source of truth for "is this visible to the public" is ``is_hidden``.
"""

from django.conf import settings
from django.db import models
from django.utils import timezone


class Moderatable(models.Model):
    # Indexed: public list/detail/feed querysets filter on it on every request.
    is_hidden = models.BooleanField(default=False, db_index=True)
    hidden_at = models.DateTimeField(null=True, blank=True)
    # SET_NULL so removing a moderator account never cascades content deletions.
    # related_name="+" disables the reverse accessor so several Moderatable
    # models can all point at User without clashing.
    hidden_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="+",
    )
    hidden_reason = models.TextField(blank=True)

    class Meta:
        abstract = True

    def hide(self, by, reason: str = "") -> None:
        self.is_hidden = True
        self.hidden_at = timezone.now()
        self.hidden_by = by
        self.hidden_reason = reason
        self.save(
            update_fields=["is_hidden", "hidden_at", "hidden_by", "hidden_reason"]
        )

    def unhide(self) -> None:
        self.is_hidden = False
        self.hidden_at = None
        self.hidden_by = None
        self.hidden_reason = ""
        self.save(
            update_fields=["is_hidden", "hidden_at", "hidden_by", "hidden_reason"]
        )
