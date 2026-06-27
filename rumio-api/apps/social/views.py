from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import Comment, Notification
from .serializers import CommentSerializer, NotificationSerializer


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
