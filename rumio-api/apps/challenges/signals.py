from django.db.models.signals import post_delete, post_save

from apps.routes.models import Route

from .services import recompute_progress_for_user


def _on_route_saved(sender, instance, created, **kwargs):
    # Recompute on every save (create *and* update): an edited activity_type or
    # a moved date window can change which challenges a route qualifies for.
    recompute_progress_for_user(instance.user_id)


def _on_route_deleted(sender, instance, **kwargs):
    # Deleting a route must lower progress again (the design is idempotent and
    # count-based), so recompute the owner's active participations.
    recompute_progress_for_user(instance.user_id)


def connect() -> None:
    post_save.connect(
        _on_route_saved, sender=Route, dispatch_uid="challenge_progress_on_route_save"
    )
    post_delete.connect(
        _on_route_deleted,
        sender=Route,
        dispatch_uid="challenge_progress_on_route_delete",
    )
