from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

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
