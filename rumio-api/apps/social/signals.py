"""Generate in-app notifications when users interact with your content."""
from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import (
    Comment,
    Completion,
    ConditionReport,
    Follow,
    Like,
    Notification,
    Review,
)


def _notify(recipient, actor, verb, route=None):
    # Never notify yourself about your own actions.
    if recipient.pk == actor.pk:
        return
    Notification.objects.create(
        recipient=recipient, actor=actor, verb=verb, route=route
    )


@receiver(post_save, sender=Like)
def on_like(sender, instance, created, **kwargs):
    if created:
        _notify(instance.route.user, instance.user, "liked", instance.route)


@receiver(post_save, sender=Comment)
def on_comment(sender, instance, created, **kwargs):
    if created:
        _notify(instance.route.user, instance.user, "commented", instance.route)


@receiver(post_save, sender=Review)
def on_review(sender, instance, created, **kwargs):
    if created:
        _notify(instance.route.user, instance.user, "reviewed", instance.route)


@receiver(post_save, sender=ConditionReport)
def on_condition(sender, instance, created, **kwargs):
    if created:
        _notify(instance.route.user, instance.user, "condition", instance.route)


@receiver(post_save, sender=Completion)
def on_completion(sender, instance, created, **kwargs):
    if created:
        _notify(instance.route.user, instance.user, "completed", instance.route)


@receiver(post_save, sender=Follow)
def on_follow(sender, instance, created, **kwargs):
    if created:
        _notify(instance.following, instance.follower, "followed")
