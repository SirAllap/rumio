from django.contrib.auth.models import AbstractUser
from django.db import models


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
    # Premium entitlement. Gates paid features (live tracking, offline maps,
    # turn-by-turn navigation); enforced server-side via core.permissions.IsPremium.
    is_premium = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.username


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
