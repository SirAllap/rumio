from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models import Count, F, Sum
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from apps.routes.models import Route
from apps.routes.serializers import RouteListSerializer
from apps.social.models import Collection, Completion, Follow
from apps.social.serializers import CollectionSerializer
from core.badges import compute_badges

from .serializers import (
    ChangePasswordSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    UserSerializer,
)
from .throttles import RegisterRateThrottle

User = get_user_model()


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]
    throttle_classes = [] if settings.TESTING else [RegisterRateThrottle]


class MeView(generics.RetrieveUpdateAPIView):
    """Retrieve or update the currently authenticated user's profile."""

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


class UserDetailView(generics.RetrieveAPIView):
    queryset = User.objects.all()
    serializer_class = UserSerializer
    lookup_field = "username"


class UserRoutesView(generics.ListAPIView):
    serializer_class = RouteListSerializer

    def get_queryset(self):
        user = get_object_or_404(User, username=self.kwargs["username"])
        qs = (
            Route.objects.filter(user=user)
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
    """Routes the given user has logged as completed (distinct, newest first)."""

    serializer_class = RouteListSerializer

    def get_queryset(self):
        user = get_object_or_404(User, username=self.kwargs["username"])
        completed_ids = (
            Completion.objects.filter(user=user)
            .order_by("route_id", "-completed_on")
            .values_list("route_id", flat=True)
            .distinct()
        )
        qs = (
            Route.objects.filter(id__in=list(completed_ids))
            .filter(is_public=True)
            .select_related("user")
            .annotate(likes_total=Count("likes", distinct=True))
            .order_by("-id")
        )
        return qs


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
