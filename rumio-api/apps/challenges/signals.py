from django.db.models.signals import post_save

from apps.routes.models import Route

from .services import update_progress_for_route


def _on_route_created(sender, instance, created, **kwargs):
    if created:
        update_progress_for_route(instance)


def connect() -> None:
    post_save.connect(
        _on_route_created, sender=Route, dispatch_uid="challenge_progress_on_route"
    )
