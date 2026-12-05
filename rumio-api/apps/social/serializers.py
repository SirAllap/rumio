from datetime import date

from django.utils import timezone
from rest_framework import serializers

from core.thumbnail import validate_image_size

from .models import (
    Collection,
    Comment,
    Completion,
    CompletionPhoto,
    ConditionReport,
    ContentReport,
    DogReport,
    Notification,
    Review,
)


class ReportInputSerializer(serializers.Serializer):
    """Validates a report request. ``target_type`` maps to a reportable model."""

    target_type = serializers.ChoiceField(choices=["route", "comment", "user"])
    target_id = serializers.IntegerField(min_value=1)
    reason = serializers.ChoiceField(choices=ContentReport.Reason.values)
    note = serializers.CharField(required=False, allow_blank=True, max_length=1000)


class BlockedUserSerializer(serializers.Serializer):
    """A user the caller has blocked (for the 'blocked users' list)."""

    username = serializers.CharField(source="blocked.username")
    name = serializers.CharField(source="blocked.name")
    avatar = serializers.ImageField(source="blocked.avatar")
    created_at = serializers.DateTimeField()


class CommentSerializer(serializers.ModelSerializer):
    user = serializers.ReadOnlyField(source="user.username")

    class Meta:
        model = Comment
        fields = ("id", "user", "body", "created_at")
        read_only_fields = ("id", "user", "created_at")


class ReviewSerializer(serializers.ModelSerializer):
    user = serializers.ReadOnlyField(source="user.username")
    user_avatar = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = (
            "id",
            "user",
            "user_avatar",
            "rating",
            "body",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "user", "created_at", "updated_at")

    def get_user_avatar(self, obj) -> str | None:
        avatar = getattr(obj.user, "avatar", None)
        if not avatar:
            return None
        request = self.context.get("request")
        url = avatar.url
        return request.build_absolute_uri(url) if request else url

    def validate_rating(self, value):
        if not 1 <= value <= 5:
            raise serializers.ValidationError("Rating must be between 1 and 5.")
        return value


class ConditionReportSerializer(serializers.ModelSerializer):
    user = serializers.ReadOnlyField(source="user.username")
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = ConditionReport
        fields = ("id", "user", "status", "status_label", "note", "created_at")
        read_only_fields = ("id", "user", "status_label", "created_at")


class DogReportSerializer(serializers.ModelSerializer):
    user = serializers.ReadOnlyField(source="user.username")
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)

    class Meta:
        model = DogReport
        fields = ("id", "user", "kind", "kind_label", "note", "km", "created_at")
        read_only_fields = ("id", "user", "kind_label", "created_at")
        extra_kwargs = {"km": {"min_value": 0, "max_value": 500}}


class CompletionPhotoSerializer(serializers.ModelSerializer):
    photo = serializers.ImageField(validators=[validate_image_size])

    class Meta:
        model = CompletionPhoto
        fields = ("id", "photo", "created_at")
        read_only_fields = ("id", "created_at")


class CompletionSerializer(serializers.ModelSerializer):
    user = serializers.ReadOnlyField(source="user.username")
    user_avatar = serializers.SerializerMethodField()
    photos = CompletionPhotoSerializer(many=True, read_only=True)

    class Meta:
        model = Completion
        fields = (
            "id", "user", "user_avatar", "completed_on",
            "note", "duration_min", "photos", "created_at",
        )
        read_only_fields = ("id", "user", "created_at")

    def get_user_avatar(self, obj) -> str | None:
        avatar = getattr(obj.user, "avatar", None)
        if not avatar:
            return None
        request = self.context.get("request")
        return request.build_absolute_uri(avatar.url) if request else avatar.url

    def validate_duration_min(self, value):
        # Up to three days; anything else is a phone left recording.
        if value is not None and not 5 <= value <= 3 * 24 * 60:
            raise serializers.ValidationError("Implausible duration.")
        return value

    def validate_completed_on(self, value):
        # Reject future dates (can't have completed a route in the future) and
        # implausibly old ones, since completions feed stats and badges.
        if value > timezone.localdate():
            raise serializers.ValidationError(
                "Completion date cannot be in the future."
            )
        if value < date(1970, 1, 1):
            raise serializers.ValidationError("Completion date is implausibly old.")
        return value


class CollectionSerializer(serializers.ModelSerializer):
    owner = serializers.ReadOnlyField(source="owner.username")
    route_count = serializers.IntegerField(source="items.count", read_only=True)
    cover = serializers.SerializerMethodField()

    class Meta:
        model = Collection
        fields = (
            "id", "name", "description", "is_public", "owner",
            "route_count", "cover", "created_at", "updated_at",
        )
        read_only_fields = ("id", "owner", "created_at", "updated_at")

    def get_cover(self, obj) -> str | None:
        item = obj.items.select_related("route").first()
        if not item or not item.route.thumbnail:
            return None
        request = self.context.get("request")
        url = item.route.thumbnail.url
        return request.build_absolute_uri(url) if request else url


class CollectionDetailSerializer(CollectionSerializer):
    routes = serializers.SerializerMethodField()

    class Meta(CollectionSerializer.Meta):
        fields = (*CollectionSerializer.Meta.fields, "routes")

    def get_routes(self, obj):
        # Imported here to avoid a circular import with apps.routes.
        from apps.routes.serializers import RouteListSerializer

        # Exclude moderator-hidden routes from the collection view.
        routes = [
            item.route
            for item in obj.items.select_related("route__user")
            if not item.route.is_hidden
        ]
        return RouteListSerializer(routes, many=True, context=self.context).data


class NotificationSerializer(serializers.ModelSerializer):
    actor = serializers.ReadOnlyField(source="actor.username")
    verb_label = serializers.CharField(source="get_verb_display", read_only=True)
    route_id = serializers.IntegerField(source="route.id", read_only=True, default=None)
    route_title = serializers.CharField(
        source="route.title", read_only=True, default=None
    )

    class Meta:
        model = Notification
        fields = (
            "id", "actor", "verb", "verb_label",
            "route_id", "route_title", "read", "created_at",
        )
