from rest_framework import serializers

from .models import Comment, Completion, ConditionReport, Notification, Review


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


class CompletionSerializer(serializers.ModelSerializer):
    user = serializers.ReadOnlyField(source="user.username")

    class Meta:
        model = Completion
        fields = ("id", "user", "completed_on", "note", "created_at")
        read_only_fields = ("id", "user", "created_at")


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
