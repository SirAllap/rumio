from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from core.thumbnail import validate_image_size

from .models import grant_signup_promo

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)
    # Override the auto-generated uniqueness validators so a taken
    # username/email does not return a distinct "already exists" error that
    # leaks account existence (enumeration). Conflicts are surfaced generically
    # in validate().
    username = serializers.CharField()
    email = serializers.EmailField()

    class Meta:
        model = User
        fields = ("id", "username", "email", "password", "name")

    def validate_password(self, value):
        # Run the configured AUTH_PASSWORD_VALIDATORS (common-password,
        # numeric-only, user-attribute similarity); DRF does not do this on its
        # own. A tentative user gives the similarity validator something to
        # compare against.
        user = User(
            username=self.initial_data.get("username", ""),
            email=self.initial_data.get("email", ""),
        )
        try:
            validate_password(value, user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value

    def validate(self, attrs):
        # Generic, non-confirming conflict handling to avoid user/email
        # enumeration: do not reveal which field already exists.
        if (
            User.objects.filter(username=attrs.get("username")).exists()
            or User.objects.filter(email__iexact=attrs.get("email")).exists()
        ):
            raise serializers.ValidationError(
                "Unable to register with the provided details."
            )
        return attrs

    def create(self, validated_data):
        password = validated_data.pop("password")
        user = User(**validated_data)
        user.set_password(password)
        user.save()
        grant_signup_promo(user)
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
    # Whether the authenticated viewer has blocked this user.
    is_blocked = serializers.SerializerMethodField()
    # Effective premium (permanent grant OR active promo). Clients read this same
    # `is_premium` key, so the promo "just works" without app/web changes.
    is_premium = serializers.SerializerMethodField()
    # Moderation flags — only ever true for the requesting user themselves, so a
    # profile response never leaks who the moderators are. The web app reads these
    # off /me to show the Moderation surface and gate superuser-only actions.
    can_moderate = serializers.SerializerMethodField()
    is_superuser = serializers.SerializerMethodField()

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
            "is_premium",
            "premium_until",
            "can_moderate",
            "is_superuser",
            "routes_count",
            "followers_count",
            "following_count",
            "is_following",
            "is_blocked",
        )
        read_only_fields = ("id", "created_at", "email_verified", "premium_until")

    def get_is_premium(self, obj) -> bool:
        return obj.has_premium

    def _is_self(self, obj) -> bool:
        request = self.context.get("request")
        return bool(
            request and request.user.is_authenticated and request.user.pk == obj.pk
        )

    def get_can_moderate(self, obj) -> bool:
        return self._is_self(obj) and obj.can_moderate

    def get_is_superuser(self, obj) -> bool:
        return self._is_self(obj) and obj.is_superuser

    def get_is_blocked(self, obj) -> bool:
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        from apps.social.models import UserBlock

        return UserBlock.objects.filter(
            blocker=request.user, blocked=obj
        ).exists()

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

    def validate_new_password(self, value):
        # Enforce the configured AUTH_PASSWORD_VALIDATORS on password change.
        user = self.context["request"].user
        try:
            validate_password(value, user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value

    def save(self, **kwargs):
        user = self.context["request"].user
        user.set_password(self.validated_data["new_password"])
        user.save(update_fields=["password"])
        # Revoke all outstanding refresh tokens so a changed password cuts off
        # any session minted before the change (e.g. a suspected compromise).
        # Access tokens are stateless and live up to their lifetime, but no new
        # access can be minted once refresh tokens are blacklisted.
        self._revoke_outstanding_tokens(user)
        return user

    @staticmethod
    def _revoke_outstanding_tokens(user):
        from rest_framework_simplejwt.token_blacklist.models import (
            BlacklistedToken,
            OutstandingToken,
        )

        for token in OutstandingToken.objects.filter(user=user):
            BlacklistedToken.objects.get_or_create(token=token)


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
