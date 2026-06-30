"""Shared moderation helpers: target resolution + audit logging.

Keeps the target_type → model mapping and the audit-write in one place so the
views stay thin and every action is logged consistently.
"""

from django.apps import apps as django_apps
from django.contrib.contenttypes.models import ContentType
from django.shortcuts import get_object_or_404

from .models import ModerationAction

# Content that can be soft-hidden / restored.
HIDEABLE = {
    "route": "routes.Route",
    "comment": "social.Comment",
    "route_photo": "routes.RoutePhoto",
    "completion_photo": "social.CompletionPhoto",
}
# Photos a moderator can remove (hide row + delete the image blob).
PHOTO_TARGETS = {
    "route_photo": "routes.RoutePhoto",
    "completion_photo": "social.CompletionPhoto",
}


def _model(label: str):
    app_label, model_name = label.split(".")
    return django_apps.get_model(app_label, model_name)


def resolve_target(target_type: str, target_id, allowed: dict):
    """Return the model instance for (target_type, target_id), or 404. Returns
    None if target_type isn't in ``allowed`` (caller validates and 400s)."""
    if target_type not in allowed:
        return None
    return get_object_or_404(_model(allowed[target_type]), pk=target_id)


def log_action(actor, action, *, target=None, reason="", report=None):
    """Write one immutable audit row. ``target_repr`` snapshots a label so the
    log stays meaningful even after a purge deletes the underlying row."""
    ct = (
        ContentType.objects.get_for_model(target.__class__)
        if target is not None
        else None
    )
    return ModerationAction.objects.create(
        actor=actor,
        action=action,
        content_type=ct,
        object_id=getattr(target, "pk", None),
        target_repr=(str(target)[:255] if target is not None else ""),
        reason=reason,
        report=report,
    )
