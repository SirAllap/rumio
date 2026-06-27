from django.urls import path

from .views import (
    CommentDeleteView,
    NotificationListView,
    mark_read,
    unread_count,
)

urlpatterns = [
    path("comments/<int:pk>/", CommentDeleteView.as_view(), name="comment-delete"),
    path("notifications/", NotificationListView.as_view(), name="notifications"),
    path(
        "notifications/unread_count/",
        unread_count,
        name="notifications-unread",
    ),
    path("notifications/mark_read/", mark_read, name="notifications-read"),
]
