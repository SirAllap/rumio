import logging

from django.conf import settings
from django.urls import path
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)

from .auth_log import client_ip
from .throttles import (
    LoginRateThrottle,
    RefreshRateThrottle,
    UsernameRateThrottle,
)
from .views import (
    AccountExportView,
    ChangePasswordView,
    EmailVerifyConfirmView,
    LogoutView,
    MeView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    PushTokenView,
    RegisterView,
    ResendVerificationView,
    SocialLoginView,
)

auth_log = logging.getLogger("rumio.auth")


class LoginView(TokenObtainPairView):
    """Login with per-IP and per-account brute-force throttles (off in tests).

    Also emits structured auth events for monitoring: a warning on each failed
    attempt (with username + client IP) and an info line on success.
    """

    throttle_classes = (
        [] if settings.TESTING else [LoginRateThrottle, UsernameRateThrottle]
    )

    def post(self, request, *args, **kwargs):
        username = request.data.get("username", "")
        try:
            response = super().post(request, *args, **kwargs)
        except Exception as exc:
            auth_log.warning(
                "login failed username=%r ip=%s reason=%s",
                username,
                client_ip(request),
                exc.__class__.__name__,
            )
            raise
        auth_log.info("login ok username=%r ip=%s", username, client_ip(request))
        return response


class ThrottledTokenRefreshView(TokenRefreshView):
    """Token refresh with a dedicated, tighter throttle scope."""

    throttle_classes = [] if settings.TESTING else [RefreshRateThrottle]


urlpatterns = [
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("social/", SocialLoginView.as_view(), name="auth-social"),
    path("refresh/", ThrottledTokenRefreshView.as_view(), name="auth-refresh"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("me/", MeView.as_view(), name="auth-me"),
    path("me/export/", AccountExportView.as_view(), name="auth-me-export"),
    path("me/push-token/", PushTokenView.as_view(), name="auth-push-token"),
    path("password/", ChangePasswordView.as_view(), name="auth-password"),
    path(
        "password/reset/",
        PasswordResetRequestView.as_view(),
        name="auth-password-reset",
    ),
    path(
        "password/reset/confirm/",
        PasswordResetConfirmView.as_view(),
        name="auth-password-reset-confirm",
    ),
    path(
        "verify-email/",
        EmailVerifyConfirmView.as_view(),
        name="auth-verify-email",
    ),
    path(
        "verify-email/resend/",
        ResendVerificationView.as_view(),
        name="auth-verify-email-resend",
    ),
]
