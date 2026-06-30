from rest_framework import serializers

from apps.social.models import ContentReport

from .models import ModerationAction
from .services import HIDEABLE, PHOTO_TARGETS


class ModerationReportSerializer(serializers.ModelSerializer):
    """A report row for the moderation queue, with a preview of its target and how
    many distinct users reported the same target (annotated as
    ``target_report_count`` by the view)."""

    reporter = serializers.CharField(source="reporter.username", read_only=True)
    target_type = serializers.SerializerMethodField()
    target = serializers.SerializerMethodField()
    report_count = serializers.SerializerMethodField()

    class Meta:
        model = ContentReport
        fields = (
            "id",
            "reason",
            "status",
            "note",
            "created_at",
            "reporter",
            "target_type",
            "target",
            "report_count",
        )

    def get_target_type(self, obj) -> str:
        return obj.content_type.model  # 'route' | 'comment' | 'user'

    def get_report_count(self, obj) -> int:
        return getattr(obj, "target_report_count", None) or 1

    def get_target(self, obj):
        t = obj.target
        if t is None:
            return {"deleted": True, "id": obj.object_id}
        model = obj.content_type.model
        if model == "route":
            return {
                "id": t.id,
                "title": t.title,
                "owner": t.user.username,
                "thumbnail": t.thumbnail.url if t.thumbnail else None,
                "is_hidden": t.is_hidden,
            }
        if model == "comment":
            return {
                "id": t.id,
                "body": t.body[:280],
                "owner": t.user.username,
                "route_id": t.route_id,
                "is_hidden": t.is_hidden,
            }
        if model == "user":
            return {"id": t.id, "username": t.username, "is_active": t.is_active}
        return {"id": getattr(t, "id", None)}


class ModerationActionLogSerializer(serializers.ModelSerializer):
    actor = serializers.CharField(source="actor.username", default=None, read_only=True)

    class Meta:
        model = ModerationAction
        fields = ("id", "actor", "action", "target_repr", "reason", "created_at")


# --- Input serializers --------------------------------------------------------


class ResolveInputSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=[
            ContentReport.Status.REVIEWED,
            ContentReport.Status.ACTIONED,
            ContentReport.Status.DISMISSED,
        ]
    )
    note = serializers.CharField(required=False, allow_blank=True, max_length=1000)


class HideInputSerializer(serializers.Serializer):
    target_type = serializers.ChoiceField(choices=sorted(HIDEABLE))
    target_id = serializers.IntegerField()
    reason = serializers.CharField(required=False, allow_blank=True, max_length=1000)


class RestoreInputSerializer(serializers.Serializer):
    target_type = serializers.ChoiceField(choices=sorted(HIDEABLE))
    target_id = serializers.IntegerField()


class PhotoRemoveInputSerializer(serializers.Serializer):
    photo_type = serializers.ChoiceField(choices=sorted(PHOTO_TARGETS))
    photo_id = serializers.IntegerField()
    reason = serializers.CharField(required=False, allow_blank=True, max_length=1000)


class PurgeInputSerializer(serializers.Serializer):
    target_type = serializers.ChoiceField(choices=sorted(HIDEABLE))
    target_id = serializers.IntegerField()
    reason = serializers.CharField(required=False, allow_blank=True, max_length=1000)
