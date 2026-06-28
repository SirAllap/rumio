from django.urls import path

from .views import (
    FollowersListView,
    FollowingListView,
    FollowView,
    UserBadgesView,
    UserCollectionsView,
    UserCompletedView,
    UserDetailView,
    UserRoutesView,
    UserStatsView,
)

urlpatterns = [
    path("<str:username>/", UserDetailView.as_view(), name="user-detail"),
    path("<str:username>/routes/", UserRoutesView.as_view(), name="user-routes"),
    path("<str:username>/stats/", UserStatsView.as_view(), name="user-stats"),
    path("<str:username>/badges/", UserBadgesView.as_view(), name="user-badges"),
    path(
        "<str:username>/completed/",
        UserCompletedView.as_view(),
        name="user-completed",
    ),
    path(
        "<str:username>/collections/",
        UserCollectionsView.as_view(),
        name="user-collections",
    ),
    path("<str:username>/follow/", FollowView.as_view(), name="user-follow"),
    path("<str:username>/followers/", FollowersListView.as_view(), name="user-followers"),
    path("<str:username>/following/", FollowingListView.as_view(), name="user-following"),
]
