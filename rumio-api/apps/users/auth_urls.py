from django.conf import settings
from django.urls import path
from rest_framework_simplejwt.views import (
    TokenObtainPairView,
    TokenRefreshView,
)

from .throttles import LoginRateThrottle
from .views import ChangePasswordView, LogoutView, MeView, RegisterView


class LoginView(TokenObtainPairView):
    """Login with a per-IP brute-force throttle (disabled while testing)."""

    throttle_classes = [] if settings.TESTING else [LoginRateThrottle]


urlpatterns = [
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("refresh/", TokenRefreshView.as_view(), name="auth-refresh"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("me/", MeView.as_view(), name="auth-me"),
    path("password/", ChangePasswordView.as_view(), name="auth-password"),
]
