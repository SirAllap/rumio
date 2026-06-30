from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone


class User(AbstractUser):
    """Rumio user.

    Extends Django's ``AbstractUser`` (which provides ``username``, ``email``
    and ``password``) with profile fields.
    """

    email = models.EmailField(unique=True)
    email_verified = models.BooleanField(default=False)
    name = models.CharField(max_length=150, blank=True)
    avatar = models.ImageField(upload_to="avatars/", blank=True, null=True)
    bio = models.TextField(blank=True)
    # Permanent premium grant (admin / future billing). Gates paid features
    # (live tracking, offline maps, turn-by-turn navigation).
    is_premium = models.BooleanField(default=False)
    # Time-limited premium, e.g. the launch promo (free for new users). Premium
    # is "active" while this is in the future — see ``has_premium``.
    premium_until = models.DateTimeField(null=True, blank=True, default=None)
    # Content moderator: can act on reports and take content down via the
    # moderation API, WITHOUT Django-admin/DB access (that's is_staff/superuser).
    # Least privilege — irreversible actions (purge, user suspension) stay
    # superuser-only. See core.permissions.IsModerator.
    is_moderator = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def can_moderate(self) -> bool:
        """Effective moderation privilege: superuser, Django staff, or moderator."""
        return bool(self.is_superuser or self.is_staff or self.is_moderator)

    @property
    def has_premium(self) -> bool:
        """Effective premium: a permanent grant OR an unexpired time-limited one.
        Single source of truth for the serializer and core.permissions.IsPremium."""
        return self.is_premium or (
            self.premium_until is not None and self.premium_until > timezone.now()
        )

    def __str__(self):
        return self.username


def grant_signup_promo(user: "User") -> None:
    """Give a brand-new user the launch promo: premium free for N months.

    No-op when the promo is disabled or the user already has an end date, so it's
    safe to call from every signup path (email + social).
    """
    if not settings.PREMIUM_PROMO_ENABLED or user.premium_until is not None:
        return
    user.premium_until = timezone.now() + timedelta(
        days=30 * settings.PREMIUM_PROMO_MONTHS
    )
    user.save(update_fields=["premium_until"])


class DeviceToken(models.Model):
    """An Expo push token for one of a user's devices.

    Powers "send this route to my phone" from the web: the mobile app registers
    its push token here on login, and the backend pushes to it via Expo. A user
    may have several (phone + tablet). ``token`` is unique, so re-registering an
    existing token just reassigns it to the current user (e.g. after a device is
    handed to someone else) instead of duplicating.
    """

    PLATFORMS = [("ios", "iOS"), ("android", "Android"), ("web", "Web")]

    user = models.ForeignKey(
        "users.User", related_name="device_tokens", on_delete=models.CASCADE
    )
    token = models.CharField(max_length=255, unique=True)
    platform = models.CharField(max_length=10, choices=PLATFORMS, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.user.username}:{self.platform or 'device'}"


class SocialAccount(models.Model):
    """Links a Rumio user to a verified third-party identity (Google/Apple).

    ``uid`` is the provider's stable subject id (``sub``). The unique constraint
    on (provider, uid) means one external identity maps to exactly one account.
    """

    PROVIDERS = [("google", "Google"), ("apple", "Apple")]

    user = models.ForeignKey(
        "users.User", related_name="social_accounts", on_delete=models.CASCADE
    )
    provider = models.CharField(max_length=20, choices=PROVIDERS)
    uid = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("provider", "uid")

    def __str__(self):
        return f"{self.provider}:{self.uid} → {self.user.username}"
