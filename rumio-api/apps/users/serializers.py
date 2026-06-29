from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from core.thumbnail import validate_image_size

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
    routes_count = serializers.SerializerMethodField()
    followers_count = serializers.SerializerMethodField()
    following_count = serializers.SerializerMethodField()

    @staticmethod
    def _count(obj, attr, related):
        # Prefer an annotated count (set on list endpoints to avoid N+1).
        annotated = getattr(obj, attr, None)
        return annotated if annotated is not None else getattr(obj, related).count()

    def get_routes_count(self, obj) -> int:
        return self._count(obj, "routes_total", "routes")

    def get_followers_count(self, obj) -> int:
        return self._count(obj, "followers_total", "followers")

    def get_following_count(self, obj) -> int:
        return self._count(obj, "following_total", "following")
    # Email is private: only returned to the account owner, never on public
    # profile / followers / following responses.
    email = serializers.SerializerMethodField()
    # Whether the authenticated viewer follows this user.
    is_following = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "name",
            "email",
            "email_verified",
            "avatar",
            "bio",
            "created_at",
            "routes_count",
            "followers_count",
            "following_count",
            "is_following",
        )
        read_only_fields = ("id", "created_at", "email_verified")

    def get_email(self, obj) -> str | None:
        request = self.context.get("request")
        if request and request.user.is_authenticated and request.user.pk == obj.pk:
            return obj.email
        return None

    def get_is_following(self, obj) -> bool:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return obj.followers.filter(follower=request.user).exists()


class ProfileUpdateSerializer(serializers.ModelSerializer):
    """Editable profile fields for the current user."""

    class Meta:
        model = User
        fields = ("name", "bio", "avatar")

    def validate_avatar(self, value):
        return validate_image_size(value)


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


class PasswordResetRequestSerializer(serializers.Serializer):
    """Request a reset link by email. Always succeeds (no account enumeration)."""

    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    """Set a new password given a valid uid + reset token."""

    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_new_password(self, value):
        try:
            validate_password(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value


class EmailVerifyConfirmSerializer(serializers.Serializer):
    """Confirm an email address given a valid uid + verification token."""

    uid = serializers.CharField()
    token = serializers.CharField()


class SocialLoginSerializer(serializers.Serializer):
    """Exchange a provider ID token for Rumio JWTs."""

    provider = serializers.ChoiceField(choices=["google", "apple"])
    id_token = serializers.CharField()
