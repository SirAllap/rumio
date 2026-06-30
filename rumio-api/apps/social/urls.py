from django.urls import path

from .views import (
    BlockDeleteView,
    BlockListCreateView,
    CollectionDetailView,
    CollectionListCreateView,
    CollectionRouteView,
    CommentDeleteView,
    CompletionPhotoView,
    NotificationListView,
    ReportCreateView,
    mark_read,
    unread_count,
)

urlpatterns = [
    path("comments/<int:pk>/", CommentDeleteView.as_view(), name="comment-delete"),
    path(
        "completions/<int:pk>/photos/",
        CompletionPhotoView.as_view(),
        name="completion-photos",
    ),
    path("notifications/", NotificationListView.as_view(), name="notifications"),
    path(
        "notifications/unread_count/",
        unread_count,
        name="notifications-unread",
    ),
    path("notifications/mark_read/", mark_read, name="notifications-read"),
    path("collections/", CollectionListCreateView.as_view(), name="collections"),
    path(
        "collections/<int:pk>/",
        CollectionDetailView.as_view(),
        name="collection-detail",
    ),
    path(
        "collections/<int:pk>/routes/<int:route_id>/",
        CollectionRouteView.as_view(),
        name="collection-route",
    ),
    path("reports/", ReportCreateView.as_view(), name="report-create"),
    path("blocks/", BlockListCreateView.as_view(), name="blocks"),
    path("blocks/<str:username>/", BlockDeleteView.as_view(), name="block-delete"),
]
