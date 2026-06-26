from rest_framework import generics
from rest_framework.permissions import IsAuthenticated

from .models import Comment
from .serializers import CommentSerializer


class CommentDeleteView(generics.DestroyAPIView):
    """Delete one of your own comments."""

    serializer_class = CommentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        # Restricting to the user's own comments makes this owner-only.
        return Comment.objects.filter(user=self.request.user)
