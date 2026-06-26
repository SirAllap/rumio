from django.contrib.auth import get_user_model
from django.db.models import Count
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
from apps.social.models import Follow

from .serializers import (
    ChangePasswordSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    UserSerializer,
)

User = get_user_model()


class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [AllowAny]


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
