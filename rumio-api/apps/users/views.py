import logging

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.db.models import Count, F, OuterRef, Q, Subquery, Sum
from django.shortcuts import get_object_or_404
from django.utils.encoding import force_str
from django.utils.http import urlsafe_base64_decode
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.routes.models import Route
from apps.routes.serializers import CompletedRouteSerializer, RouteListSerializer
from apps.social.models import Collection, Completion, Follow
from apps.social.serializers import CollectionSerializer
from core.badges import compute_badges
from core.social import SocialAuthError, verify_id_token
from core.throttles import (
    FollowRateThrottle,
    PushTokenRateThrottle,
    SocialLoginRateThrottle,
    VerifyResendRateThrottle,
    when_enabled,
)

from .auth_log import client_ip
from .emails import send_password_reset_email, send_verification_email
from .models import DeviceToken, SocialAccount, grant_signup_promo
from .serializers import (
    ChangePasswordSerializer,
    EmailVerifyConfirmSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    SocialLoginSerializer,
    UserSerializer,
)
from .services import anonymize_user, export_user_data
from .throttles import PasswordResetRateThrottle, RegisterRateThrottle
from .tokens import email_verification_token

User = get_user_model()
auth_log = logging.getLogger("rumio.auth")


def _unique_username(email: str) -> str:
    """Derive a unique username from an email's local part."""
    base = "".join(c for c in email.split("@")[0] if c.isalnum()) or "user"
    base = base[:140]
    username = base
    suffix = 1
    while User.objects.filter(username=username).exists():
        username = f"{base}{suffix}"
        suffix += 1
    return username


def _social_user(provider: str, info: dict) -> User:
    """Find or create the Rumio user behind a verified social identity.

    Resolution order: existing social link → existing account with the same
    (provider-verified) email → a brand-new account. New social accounts have an
    unusable password and a verified email.
    """
    link = (
        SocialAccount.objects.filter(provider=provider, uid=info["sub"])
        .select_related("user")
        .first()
    )
    if link:
        return link.user

    user = User.objects.filter(email__iexact=info["email"]).first()
    if user is None:
        user = User(
            username=_unique_username(info["email"]),
            email=info["email"],
            name=info["name"],
            email_verified=True,
        )
        user.set_unusable_password()
        user.save()
        grant_signup_promo(user)
    elif not user.email_verified:
        # The provider verified this email, so trust it on the existing account.
        user.email_verified = True
        user.save(update_fields=["email_verified"])

    SocialAccount.objects.create(user=user, provider=provider, uid=info["sub"])
    return user


def _user_from_uid(uid):
    """Resolve a base64-encoded user pk to a User, or None if it doesn't exist."""
    try:
        pk = force_str(urlsafe_base64_decode(uid))
        return User.objects.get(pk=pk)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        return None


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    throttle_classes = [] if settings.TESTING else [RegisterRateThrottle]

    def perform_create(self, serializer):
        user = serializer.save()
        # Kick off email verification. Best-effort: a mail failure must not
        # break signup (the user can request a resend).
        send_verification_email(user)


class MeView(generics.RetrieveUpdateDestroyAPIView):
    """Retrieve, update or delete the currently authenticated user's account."""

    permission_classes = [IsAuthenticated]

    def get_object(self):
        return self.request.user

    def get_serializer_class(self):
        if self.request.method in ("PUT", "PATCH"):
            return ProfileUpdateSerializer
        return UserSerializer

    def update(self, request, *args, **kwargs):
        super().update(request, *args, **kwargs)
        # Return the full profile representation after updating.
        return Response(UserSerializer(self.get_object(), context={"request": request}).data)

    def destroy(self, request, *args, **kwargs):
        # Anonymize instead of deleting the row, so the user's routes/comments
        # survive but are de-authored. This also blacklists their tokens.
        anonymize_user(request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PushTokenView(APIView):
    """Register / unregister the caller's Expo push token for this device.

    The mobile app POSTs its token after login so the backend can deliver
    "send to phone" pushes; it DELETEs on logout. POSTing a token already owned
    by another account reassigns it (the device changed hands).
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = when_enabled(PushTokenRateThrottle)

    def post(self, request):
        token = (request.data.get("token") or "").strip()
        if not token:
            return Response(
                {"detail": "token is required."}, status=status.HTTP_400_BAD_REQUEST
            )
        platform = (request.data.get("platform") or "").strip()[:10]
        DeviceToken.objects.update_or_create(
            token=token,
            defaults={"user": request.user, "platform": platform},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    def delete(self, request):
        token = (request.data.get("token") or "").strip()
        if token:
            DeviceToken.objects.filter(user=request.user, token=token).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(request=None, responses={200: None})
class AccountExportView(APIView):
    """Download a JSON archive of the authenticated user's data (portability)."""

    permission_classes = [IsAuthenticated]
    serializer_class = None

    def post(self, request):
        data = export_user_data(request.user)
        response = Response(data)
        response["Content-Disposition"] = (
            'attachment; filename="rumio-data-export.json"'
        )
        return response


@extend_schema(request=None, responses={205: None, 400: None})
class LogoutView(APIView):
    """Blacklist a refresh token so it can no longer be used."""

    permission_classes = [IsAuthenticated]
    serializer_class = None

    def post(self, request):
        token = request.data.get("refresh")
        if not token:
            return Response(
                {"detail": "refresh token required"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            RefreshToken(token).blacklist()
        except TokenError:
            # Already invalid/expired — the client is effectively logged out.
            pass
        return Response(status=status.HTTP_205_RESET_CONTENT)


class ChangePasswordView(generics.GenericAPIView):
    serializer_class = ChangePasswordSerializer
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PasswordResetRequestView(generics.GenericAPIView):
    """Email a password-reset link. Returns 204 regardless of whether the
    address exists, so the endpoint can't be used to enumerate accounts."""

    serializer_class = PasswordResetRequestSerializer
    permission_classes = [AllowAny]
    throttle_classes = [] if settings.TESTING else [PasswordResetRateThrottle]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.filter(
            email__iexact=serializer.validated_data["email"]
        ).first()
        if user:
            send_password_reset_email(user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PasswordResetConfirmView(generics.GenericAPIView):
    """Set a new password given a valid uid + reset token from the email link."""

    serializer_class = PasswordResetConfirmSerializer
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = _user_from_uid(data["uid"])
        if user is None or not default_token_generator.check_token(
            user, data["token"]
        ):
            return Response(
                {"detail": "Invalid or expired reset link."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.set_password(data["new_password"])
        user.save(update_fields=["password"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class EmailVerifyConfirmView(generics.GenericAPIView):
    """Confirm an email address given a valid uid + verification token."""

    serializer_class = EmailVerifyConfirmSerializer
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = _user_from_uid(data["uid"])
        if user is None or not email_verification_token.check_token(
            user, data["token"]
        ):
            return Response(
                {"detail": "Invalid or expired verification link."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not user.email_verified:
            user.email_verified = True
            user.save(update_fields=["email_verified"])
        return Response({"email_verified": True})


@extend_schema(request=None, responses={204: None})
class ResendVerificationView(APIView):
    """Re-send the verification email to the authenticated user."""

    permission_classes = [IsAuthenticated]
    throttle_classes = when_enabled(VerifyResendRateThrottle)
    serializer_class = None

    def post(self, request):
        if not request.user.email_verified:
            send_verification_email(request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class SocialLoginView(generics.GenericAPIView):
    """Sign in with a Google/Apple ID token, returning Rumio JWTs.

    Mirrors the login response shape ({access, refresh}); a new account is
    created on first sign-in.
    """

    serializer_class = SocialLoginSerializer
    permission_classes = [AllowAny]
    throttle_classes = when_enabled(SocialLoginRateThrottle)

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        provider = serializer.validated_data["provider"]
        try:
            info = verify_id_token(provider, serializer.validated_data["id_token"])
        except SocialAuthError as exc:
            auth_log.warning(
                "social login failed provider=%s ip=%s reason=%s",
                provider,
                client_ip(request),
                exc,
            )
            return Response(
                {"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST
            )
        user = _social_user(provider, info)
        auth_log.info(
            "social login ok provider=%s username=%r", provider, user.username
        )
        refresh = RefreshToken.for_user(user)
        return Response(
            {"access": str(refresh.access_token), "refresh": str(refresh)}
        )


class UserDetailView(generics.RetrieveAPIView):
    queryset = User.objects.all()
    serializer_class = UserSerializer
    lookup_field = "username"


class UserRoutesView(generics.ListAPIView):
    serializer_class = RouteListSerializer

    def get_queryset(self):
        user = get_object_or_404(User, username=self.kwargs["username"])
        qs = (
            # Variants (the loop of an out-and-back…) live inside their main
            # route's toggle, not as separate cards.
            Route.objects.filter(user=user, is_hidden=False, variant_of__isnull=True)
            .select_related("user")
            .annotate(likes_total=Count("likes", distinct=True))
        )
        # Only the owner sees their private routes.
        if self.request.user != user:
            qs = qs.filter(is_public=True)
        return qs


class UserStatsView(APIView):
    """Aggregate personal stats from a user's completion logbook."""

    permission_classes = [AllowAny]

    def get(self, request, username):
        user = get_object_or_404(User, username=username)
        completions = Completion.objects.filter(user=user)

        totals = completions.aggregate(
            total_activities=Count("id"),
            routes_completed=Count("route", distinct=True),
            total_distance_km=Sum("route__distance_km"),
            total_elevation_m=Sum("route__elevation_gain_m"),
        )
        by_activity = list(
            completions.values(activity_type=F("route__activity_type"))
            .annotate(
                count=Count("id"),
                distance_km=Sum("route__distance_km"),
            )
            .order_by("-count")
        )
        return Response(
            {
                "routes_created": Route.objects.filter(user=user).count(),
                "routes_completed": totals["routes_completed"] or 0,
                "total_activities": totals["total_activities"] or 0,
                "total_distance_km": round(totals["total_distance_km"] or 0, 1),
                "total_elevation_m": int(totals["total_elevation_m"] or 0),
                "by_activity": by_activity,
            }
        )


class UserBadgesView(APIView):
    """Achievement badges earned (and in-progress) for a user."""

    permission_classes = [AllowAny]

    def get(self, request, username):
        user = get_object_or_404(User, username=username)
        completions = Completion.objects.filter(user=user)
        totals = completions.aggregate(
            routes_completed=Count("route", distinct=True),
            total_distance_km=Sum("route__distance_km"),
            total_elevation_m=Sum("route__elevation_gain_m"),
            activity_types=Count("route__activity_type", distinct=True),
        )
        stats = {
            "routes_completed": totals["routes_completed"] or 0,
            "total_distance_km": round(totals["total_distance_km"] or 0, 1),
            "total_elevation_m": int(totals["total_elevation_m"] or 0),
            "activity_types": totals["activity_types"] or 0,
            "routes_created": Route.objects.filter(user=user).count(),
            "followers": Follow.objects.filter(following=user).count(),
        }
        badges = compute_badges(stats)
        return Response(
            {
                "earned_count": sum(1 for b in badges if b["earned"]),
                "total_count": len(badges),
                "badges": badges,
            }
        )


class UserCollectionsView(generics.ListAPIView):
    """A user's collections — public ones, plus your own private ones."""

    serializer_class = CollectionSerializer

    def get_queryset(self):
        user = get_object_or_404(User, username=self.kwargs["username"])
        qs = Collection.objects.filter(owner=user)
        if self.request.user != user:
            qs = qs.filter(is_public=True)
        return qs


class UserCompletedView(generics.ListAPIView):
    """Routes the given user has logged as completed (distinct, latest walk first).

    Each one carries ``completed_on``, the day of the last walk. You also see
    your own private routes here; nobody else does.
    """

    serializer_class = CompletedRouteSerializer

    def get_queryset(self):
        user = get_object_or_404(User, username=self.kwargs["username"])
        visible = Q(is_public=True, is_hidden=False)
        if self.request.user == user:
            visible |= Q(user=user)
        last_walk = (
            Completion.objects.filter(user=user, route=OuterRef("pk"))
            .order_by("-completed_on")
            .values("completed_on")[:1]
        )
        return (
            Route.objects.annotate(completed_on=Subquery(last_walk))
            .filter(visible, completed_on__isnull=False)
            .select_related("user")
            .annotate(likes_total=Count("likes", distinct=True))
            .order_by("-completed_on", "-id")
        )


def _with_counts(qs):
    return qs.annotate(
        routes_total=Count("routes", distinct=True),
        followers_total=Count("followers", distinct=True),
        following_total=Count("following", distinct=True),
    )


class FollowersListView(generics.ListAPIView):
    """Users who follow the given user."""

    serializer_class = UserSerializer

    def get_queryset(self):
        user = get_object_or_404(User, username=self.kwargs["username"])
        return _with_counts(User.objects.filter(following__following=user))


class FollowingListView(generics.ListAPIView):
    """Users the given user follows."""

    serializer_class = UserSerializer

    def get_queryset(self):
        user = get_object_or_404(User, username=self.kwargs["username"])
        return _with_counts(User.objects.filter(followers__follower=user))


@extend_schema(request=None, responses={201: None, 204: None, 400: None})
class FollowView(APIView):
    """Follow or unfollow a user by username."""

    permission_classes = [IsAuthenticated]
    throttle_classes = when_enabled(FollowRateThrottle)
    serializer_class = None

    def post(self, request, username):
        target = get_object_or_404(User, username=username)
        if target == request.user:
            return Response(
                {"detail": "You cannot follow yourself."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        Follow.objects.get_or_create(follower=request.user, following=target)
        return Response(status=status.HTTP_201_CREATED)

    def delete(self, request, username):
        target = get_object_or_404(User, username=username)
        Follow.objects.filter(follower=request.user, following=target).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
