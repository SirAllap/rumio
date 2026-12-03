from django.conf import settings
from rest_framework.permissions import BasePermission


class IsPremium(BasePermission):
    """Allow access only to authenticated users with an active premium entitlement.

    Apply to premium-only endpoints (live tracking, offline downloads, ...) so the
    paid features are enforced server-side — a non-premium client calling the API
    directly gets 403, not just a hidden button.
    """

    message = "A Rumio Premium subscription is required for this feature."

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False
        # Launch switch: while PREMIUM_FREE_FOR_ALL is on, every signed-in user
        # gets the premium features. Turn it off to enforce the paywall again.
        if getattr(settings, "PREMIUM_FREE_FOR_ALL", False):
            return True
        # Effective premium: permanent grant OR an active time-limited promo.
        return bool(getattr(user, "has_premium", False))


class IsModerator(BasePermission):
    """Allow only content moderators (moderator flag, Django staff, or superuser).

    Gates the moderation API so a non-moderator calling it directly gets 403.
    Reversible content actions (hide/restore/resolve) are allowed here; the
    irreversible ones (purge, user suspension) require IsSuperuser on top.
    """

    message = "Moderator access is required."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user and user.is_authenticated and getattr(user, "can_moderate", False)
        )


class IsSuperuser(BasePermission):
    """Allow only superusers — for irreversible moderation (purge, suspension)."""

    message = "Superuser access is required for this action."

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_superuser)
