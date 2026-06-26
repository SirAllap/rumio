from django.contrib.auth import get_user_model
from rest_framework import serializers

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ("id", "username", "email", "password", "name")

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        return user


class UserSerializer(serializers.ModelSerializer):
    routes_count = serializers.IntegerField(source="routes.count", read_only=True)
    followers_count = serializers.IntegerField(
        source="followers.count", read_only=True
    )
    following_count = serializers.IntegerField(
        source="following.count", read_only=True
    )

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "name",
            "email",
            "avatar",
            "bio",
            "created_at",
            "routes_count",
            "followers_count",
            "following_count",
        )
        read_only_fields = ("id", "created_at", "email")


class ProfileUpdateSerializer(serializers.ModelSerializer):
    """Editable profile fields for the current user."""

    class Meta:
        model = User
        fields = ("name", "bio", "avatar")


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_old_password(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError("Current password is incorrect.")
        return value

    def save(self, **kwargs):
        user = self.context["request"].user
        user.set_password(self.validated_data["new_password"])
        user.save(update_fields=["password"])
        return user
