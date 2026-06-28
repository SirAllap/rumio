from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from apps.routes.models import Route


class Like(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="likes"
    )
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, related_name="likes"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "route")


class Comment(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="comments"
    )
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, related_name="comments"
    )
    body = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class Review(models.Model):
    """A 1–5 star rating with an optional written review. One per user/route."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reviews"
    )
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, related_name="reviews"
    )
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    body = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("user", "route")
        ordering = ["-created_at"]


class ConditionReport(models.Model):
    """A timely trail-condition report (most-requested community feature)."""

    class Status(models.TextChoices):
        GOOD = "good", "Good / clear"
        DRY = "dry", "Dry"
        MUDDY = "muddy", "Muddy"
        WET = "wet", "Wet"
        SNOW = "snow", "Snow"
        ICY = "icy", "Icy"
        OVERGROWN = "overgrown", "Overgrown"
        FLOODED = "flooded", "Flooded"
        CLOSED = "closed", "Closed"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="condition_reports",
    )
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, related_name="conditions"
    )
    status = models.CharField(max_length=20, choices=Status.choices)
    note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class Follow(models.Model):
    follower = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="following"
    )
    following = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="followers"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("follower", "following")


class Saved(models.Model):
    """A user bookmarking a route to find later."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="saved_routes"
    )
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, related_name="saves"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("user", "route")
        ordering = ["-created_at"]


class Collection(models.Model):
    """A user-curated, named list of routes (e.g. "Wishlist", "Summer trips")."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="collections",
    )
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True)
    is_public = models.BooleanField(default=True)
    routes = models.ManyToManyField(
        Route, through="CollectionItem", related_name="collections"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]


class CollectionItem(models.Model):
    """A route's membership in a collection."""

    collection = models.ForeignKey(
        Collection, on_delete=models.CASCADE, related_name="items"
    )
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, related_name="collection_items"
    )
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("collection", "route")
        ordering = ["-added_at"]


class Notification(models.Model):
    """An in-app notification: actor did <verb> on the recipient's content."""

    class Verb(models.TextChoices):
        LIKED = "liked", "liked your route"
        COMMENTED = "commented", "commented on your route"
        REVIEWED = "reviewed", "reviewed your route"
        CONDITION = "condition", "reported conditions on your route"
        COMPLETED = "completed", "completed your route"
        FOLLOWED = "followed", "started following you"

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="+",
    )
    verb = models.CharField(max_length=20, choices=Verb.choices)
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, null=True, blank=True
    )
    read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["recipient", "read"])]


class Completion(models.Model):
    """A logbook entry: a user recording that they have done a route.

    Multiple entries per user/route are allowed — you can hike a trail more
    than once — so each row is one logged activity. Powers personal stats.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="completions",
    )
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, related_name="completions"
    )
    completed_on = models.DateField(default=timezone.localdate)
    note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-completed_on", "-created_at"]
        indexes = [models.Index(fields=["user", "route"])]


class CompletionPhoto(models.Model):
    """A photo attached to a completion — turns a logbook entry into a trip report."""

    completion = models.ForeignKey(
        Completion, on_delete=models.CASCADE, related_name="photos"
    )
    photo = models.ImageField(upload_to="completion_photos/")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]


class Download(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="downloads",
        null=True,
        blank=True,
    )
    route = models.ForeignKey(
        Route, on_delete=models.CASCADE, related_name="downloads"
    )
    created_at = models.DateTimeField(auto_now_add=True)
