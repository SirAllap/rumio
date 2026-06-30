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
        return bool(
            user
            and user.is_authenticated
            # Effective premium: permanent grant OR an active time-limited promo.
            and getattr(user, "has_premium", False)
        )
