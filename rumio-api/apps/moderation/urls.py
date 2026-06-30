from django.urls import path

from . import views

urlpatterns = [
    path("reports/", views.ReportListView.as_view(), name="moderation-reports"),
    path(
        "reports/<int:pk>/resolve/",
        views.ReportResolveView.as_view(),
        name="moderation-report-resolve",
    ),
    path("hide/", views.HideView.as_view(), name="moderation-hide"),
    path("restore/", views.RestoreView.as_view(), name="moderation-restore"),
    path("photos/remove/", views.PhotoRemoveView.as_view(), name="moderation-photo-remove"),
    path("actions/", views.ActionLogView.as_view(), name="moderation-actions"),
    path(
        "users/<str:username>/suspend/",
        views.UserSuspendView.as_view(),
        name="moderation-user-suspend",
    ),
    path(
        "users/<str:username>/reinstate/",
        views.UserReinstateView.as_view(),
        name="moderation-user-reinstate",
    ),
    path("purge/", views.PurgeView.as_view(), name="moderation-purge"),
]
