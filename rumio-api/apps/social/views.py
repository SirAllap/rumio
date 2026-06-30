from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.contenttypes.models import ContentType
from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.routes.models import Route

from .models import (
    Collection,
    Comment,
    Completion,
    ContentReport,
    Follow,
    Notification,
    UserBlock,
)
from .serializers import (
    BlockedUserSerializer,
    CollectionDetailSerializer,
    CollectionSerializer,
    CommentSerializer,
    CompletionPhotoSerializer,
    NotificationSerializer,
    ReportInputSerializer,
)

User = get_user_model()

# target_type from the client → the model whose row is being reported.
_REPORT_TARGETS = {"route": Route, "comment": Comment, "user": User}


class CommentDeleteView(generics.DestroyAPIView):
    """Delete one of your own comments."""

    serializer_class = CommentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        # Restricting to the user's own comments makes this owner-only.
        return Comment.objects.filter(user=self.request.user)


class NotificationListView(generics.ListAPIView):
    """The current user's notifications, newest first (paginated)."""

    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Notification.objects.filter(
            recipient=self.request.user
        ).select_related("actor", "route")


class CollectionListCreateView(generics.ListCreateAPIView):
    """The current user's collections (newest first), or create a new one."""

    serializer_class = CollectionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Collection.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class CollectionDetailView(generics.RetrieveUpdateDestroyAPIView):
    """Retrieve a collection (public, or owner) or edit/delete it (owner only)."""

    serializer_class = CollectionDetailSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        user = self.request.user
        qs = Collection.objects.all()
        if self.request.method in ("PUT", "PATCH", "DELETE"):
            # Mutations are owner-only.
            return qs.filter(owner=user) if user.is_authenticated else qs.none()
        # Reads: public collections, plus your own private ones.
        if user.is_authenticated:
            return qs.filter(Q(is_public=True) | Q(owner=user))
        return qs.filter(is_public=True)


class CollectionRouteView(APIView):
    """Add or remove a route from one of the caller's collections."""

    permission_classes = [IsAuthenticated]

    def _get_collection(self, request, pk):
        return get_object_or_404(Collection, pk=pk, owner=request.user)

    def post(self, request, pk, route_id):
        collection = self._get_collection(request, pk)
        route = get_object_or_404(Route, pk=route_id)
        collection.routes.add(route)
        collection.save(update_fields=["updated_at"])
        return Response(status=status.HTTP_201_CREATED)

    def delete(self, request, pk, route_id):
        collection = self._get_collection(request, pk)
        collection.routes.remove(route_id)
        collection.save(update_fields=["updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class CompletionPhotoView(APIView):
    """Attach a photo to one of your completions (a trip report)."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        completion = get_object_or_404(Completion, pk=pk, user=request.user)
        serializer = CompletionPhotoSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        serializer.save(completion=completion)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class ReportCreateView(APIView):
    """Flag a route, comment, or user for moderator review. Idempotent: a second
    report of the same target by the same user updates it rather than erroring."""

    permission_classes = [IsAuthenticated]
    # Tighter, dedicated limit (settings: "report") below the global user rate.
    throttle_classes = [] if settings.TESTING else [ScopedRateThrottle]
    throttle_scope = "report"

    def post(self, request):
        serializer = ReportInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        model = _REPORT_TARGETS[data["target_type"]]
        target = get_object_or_404(model, pk=data["target_id"])
        ContentReport.objects.update_or_create(
            reporter=request.user,
            content_type=ContentType.objects.get_for_model(model),
            object_id=target.pk,
            defaults={"reason": data["reason"], "note": data.get("note", "")},
        )
        return Response(status=status.HTTP_201_CREATED)


class BlockListCreateView(APIView):
    """List who the caller has blocked, or block a user by ``username``."""

    permission_classes = [IsAuthenticated]
    # Tighter, dedicated limit (settings: "block") below the global user rate.
    throttle_classes = [] if settings.TESTING else [ScopedRateThrottle]
    throttle_scope = "block"

    def get(self, request):
        blocks = UserBlock.objects.filter(blocker=request.user).select_related(
            "blocked"
        )
        return Response(BlockedUserSerializer(blocks, many=True).data)

    def post(self, request):
        username = request.data.get("username")
        target = get_object_or_404(User, username=username)
        if target == request.user:
            return Response(
                {"detail": "You can't block yourself."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        UserBlock.objects.get_or_create(blocker=request.user, blocked=target)
        # Blocking severs any follow relationship in both directions.
        Follow.objects.filter(
            Q(follower=request.user, following=target)
            | Q(follower=target, following=request.user)
        ).delete()
        return Response(status=status.HTTP_201_CREATED)


class BlockDeleteView(APIView):
    """Unblock a previously-blocked user."""

    permission_classes = [IsAuthenticated]

    def delete(self, request, username):
        target = get_object_or_404(User, username=username)
        UserBlock.objects.filter(blocker=request.user, blocked=target).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def unread_count(request):
    count = Notification.objects.filter(recipient=request.user, read=False).count()
    return Response({"count": count})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def mark_read(request):
    """Mark all of the user's notifications as read."""
    Notification.objects.filter(recipient=request.user, read=False).update(read=True)
    return Response(status=status.HTTP_204_NO_CONTENT)
