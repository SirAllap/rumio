from django.conf import settings
from django.contrib.contenttypes.fields import GenericForeignKey
from django.contrib.contenttypes.models import ContentType
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

from apps.moderation.mixins import Moderatable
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


class Comment(Moderatable):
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


class DogReport(models.Model):
    """Something on a route other dog owners should know (community, expires)."""

    class Kind(models.TextChoices):
        PROCESSIONARY = "processionary", "Processionary caterpillars"
        LIVESTOCK = "livestock", "Livestock loose"
        GUARD_DOGS = "guard_dogs", "Guard dogs (mastiffs)"
        DRY_FOUNTAIN = "dry_fountain", "Fountain dry"
        WATER_OK = "water_ok", "Fountain with water"
        NO_GATE = "no_gate", "Cattle grid without side gate"
        HUNTING = "hunting", "Hunt (batida)"
        POISON = "poison", "Poison baits warning"
        BANNED_SIGN = "banned_sign", "No-dogs sign"
        FOXTAILS = "foxtails", "Lots of grass awns"
        OTHER = "other", "Other"

    # How long each kind stays relevant (days).
    TTL_DAYS = {
        "processionary": 30,
        "livestock": 7,
        "guard_dogs": 60,
        "dry_fountain": 30,
        "water_ok": 30,
        "no_gate": 365,
        "hunting": 2,
        "poison": 30,
        "banned_sign": 365,
        "foxtails": 30,
        "other": 14,
    }

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="dog_reports"
    )
    route = models.ForeignKey(Route, on_delete=models.CASCADE, related_name="dog_reports")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    note = models.CharField(max_length=280, blank=True)
    # Where on the route (optional): km from the start.
    km = models.FloatField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.kind} on {self.route_id}"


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
    # How long it took, start to finish with stops (when followed in the app):
    # "lo que tarda la gente" on the route page.
    duration_min = models.PositiveIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-completed_on", "-created_at"]
        indexes = [models.Index(fields=["user", "route"])]


class CompletionPhoto(Moderatable):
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


class ContentReport(models.Model):
    """A user flagging objectionable content (a route, comment, or user) for
    review. Required for app-store UGC compliance; reviewed via Django admin."""

    class Reason(models.TextChoices):
        SPAM = "spam", "Spam or misleading"
        INAPPROPRIATE = "inappropriate", "Inappropriate or offensive"
        HARASSMENT = "harassment", "Harassment or abuse"
        DANGEROUS = "dangerous", "Dangerous or unsafe"
        OTHER = "other", "Other"

    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        REVIEWED = "reviewed", "Reviewed"
        ACTIONED = "actioned", "Actioned"
        DISMISSED = "dismissed", "Dismissed"

    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="content_reports",
    )
    # Generic target so any model (Route, Comment, User) can be reported.
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    target = GenericForeignKey("content_type", "object_id")
    reason = models.CharField(max_length=20, choices=Reason.choices)
    note = models.TextField(blank=True)
    status = models.CharField(
        max_length=12, choices=Status.choices, default=Status.PENDING
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["status", "created_at"],
                name="social_cont_status_created_idx",
            )
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["reporter", "content_type", "object_id"],
                name="unique_report_per_reporter_target",
            )
        ]


class UserBlock(models.Model):
    """A user blocking another. Hides content from each other (bidirectional)."""

    blocker = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="blocking"
    )
    blocked = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="blocked_by"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("blocker", "blocked")
        ordering = ["-created_at"]


def blocked_user_ids(user) -> set[int]:
    """Ids of users hidden from ``user``: those they blocked OR who blocked them
    (blocking is bidirectional). Empty for anonymous users."""
    if not user or not user.is_authenticated:
        return set()
    blocked = UserBlock.objects.filter(blocker=user).values_list("blocked_id", flat=True)
    blockers = UserBlock.objects.filter(blocked=user).values_list(
        "blocker_id", flat=True
    )
    return set(blocked) | set(blockers)
