from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.routes.models import Route

from .models import Collection, Comment, Completion, Notification
from .serializers import (
    CollectionDetailSerializer,
    CollectionSerializer,
    CommentSerializer,
    CompletionPhotoSerializer,
    NotificationSerializer,
)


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
