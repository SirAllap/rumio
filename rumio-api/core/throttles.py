"""Per-endpoint write throttles for abuse-prone actions.

Defence-in-depth on top of the global ``anon``/``user`` throttles: each class
caps one scope (per authenticated user, or per IP for anonymous callers) well
above normal interactive use, so a single account/IP can't flood comments,
reviews, follows, push notifications, etc.

Each ``scope`` must have a matching rate in ``DEFAULT_THROTTLE_RATES``
(rumio/settings.py). Safe (read) methods are never throttled here, so attaching
one of these to a mixed ``get``/``post`` action only limits the writes. Use
``when_enabled(...)`` so throttling is skipped under ``TESTING`` — mirroring the
existing scoped-throttle views.
"""

from django.conf import settings
from rest_framework.permissions import SAFE_METHODS
from rest_framework.throttling import UserRateThrottle


class _WriteScopedThrottle(UserRateThrottle):
    """UserRateThrottle for one scope that ignores read (safe-method) requests."""

    scope = ""  # subclasses set this; must exist in DEFAULT_THROTTLE_RATES

    def get_cache_key(self, request, view):
        if request.method in SAFE_METHODS:
            return None  # never throttle reads
        return super().get_cache_key(request, view)


class CommentRateThrottle(_WriteScopedThrottle):
    scope = "comment"


class ReviewRateThrottle(_WriteScopedThrottle):
    scope = "review"


class ConditionRateThrottle(_WriteScopedThrottle):
    scope = "condition"


class DogReportRateThrottle(_WriteScopedThrottle):
    scope = "dog_report"


class DogInfoRateThrottle(_WriteScopedThrottle):
    scope = "dog_info"


class CompletionRateThrottle(_WriteScopedThrottle):
    scope = "completion"


class PhotoRateThrottle(_WriteScopedThrottle):
    scope = "photo"


class FollowRateThrottle(_WriteScopedThrottle):
    scope = "follow"


class PushSendRateThrottle(_WriteScopedThrottle):
    scope = "push_send"


class PushTokenRateThrottle(_WriteScopedThrottle):
    scope = "push_token"


class VerifyResendRateThrottle(_WriteScopedThrottle):
    scope = "verify_resend"


class SocialLoginRateThrottle(_WriteScopedThrottle):
    scope = "social_login"


def when_enabled(*throttles):
    """The given throttle classes, or ``[]`` under TESTING (keeps tests
    deterministic and matches the existing scoped-throttle views)."""
    return [] if settings.TESTING else list(throttles)
