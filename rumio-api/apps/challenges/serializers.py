from rest_framework import serializers

from .models import Challenge, ChallengeUser


class ChallengeSerializer(serializers.ModelSerializer):
    participants_count = serializers.IntegerField(
        source="participants.count", read_only=True
    )
    joined = serializers.SerializerMethodField()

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
        )

    def get_joined(self, obj) -> bool:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return obj.participants.filter(user=request.user).exists()


class ChallengeUserSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChallengeUser
        fields = ("id", "challenge", "user", "progress", "completed_at")
        read_only_fields = fields
