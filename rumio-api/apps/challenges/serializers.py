from rest_framework import serializers

from .models import Challenge, ChallengeUser


class ChallengeSerializer(serializers.ModelSerializer):
    participants_count = serializers.IntegerField(
        source="participants.count", read_only=True
    )
    joined = serializers.SerializerMethodField()
    progress = serializers.SerializerMethodField()
    completed = serializers.SerializerMethodField()

    class Meta:
        model = Challenge
        fields = (
            "id",
            "title",
            "description",
            "activity_type",
            "target_count",
            "start_date",
            "end_date",
            "participants_count",
            "joined",
            "progress",
            "completed",
        )

    def _participation(self, obj):
        """Return the requesting user's ChallengeUser, or None.

        Uses the ``my_participation`` list prefetched by the viewset when
        available; falls back to a query (e.g. on the detail/join response).
        """
        prefetched = getattr(obj, "my_participation", None)
        if prefetched is not None:
            return prefetched[0] if prefetched else None
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        return obj.participants.filter(user=request.user).first()

    def get_joined(self, obj) -> bool:
        return self._participation(obj) is not None

    def get_progress(self, obj) -> int:
        participation = self._participation(obj)
        return participation.progress if participation else 0

    def get_completed(self, obj) -> bool:
        participation = self._participation(obj)
        return bool(participation and participation.completed_at)


class ChallengeUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChallengeUser
        fields = ("id", "challenge", "user", "progress", "completed_at")
        read_only_fields = fields
