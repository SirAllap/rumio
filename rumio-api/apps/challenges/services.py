"""Challenge progress logic.

Progress is always derived by *counting* the qualifying routes a participant has
in the challenge window, rather than incrementing a counter. Counting is
idempotent: joining backfills routes you already logged, re-running can't double
count, and deleting a route correctly lowers your progress.
"""
from __future__ import annotations

from django.utils import timezone

from .models import ChallengeUser


def qualifying_routes_count(challenge, user) -> int:
    """How many of ``user``'s routes count toward ``challenge``.

    A route counts when it was created within the challenge's date window and
    the activity type matches (challenges with a blank activity_type accept any
    activity).
    """
    # Imported lazily to avoid a circular import at app-loading time.
    from apps.routes.models import Route

    qs = Route.objects.filter(
        user=user,
        is_hidden=False,
        created_at__date__gte=challenge.start_date,
        created_at__date__lte=challenge.end_date,
    )
    if challenge.activity_type:
        qs = qs.filter(activity_type=challenge.activity_type)
    return qs.count()


def recompute_progress(participation: ChallengeUser) -> ChallengeUser:
    """Recompute and persist ``participation.progress`` from qualifying routes.

    Sets ``completed_at`` the first time the target is reached and clears it
    again if the count later drops below the target. Returns the updated
    in-memory instance.
    """
    challenge = participation.challenge
    count = qualifying_routes_count(challenge, participation.user)

    completed_at = participation.completed_at
    if count >= challenge.target_count:
        if completed_at is None:
            completed_at = timezone.now()
    else:
        completed_at = None

    ChallengeUser.objects.filter(pk=participation.pk).update(
        progress=count, completed_at=completed_at
    )
    participation.progress = count
    participation.completed_at = completed_at
    return participation


def update_progress_for_route(route) -> None:
    """Recompute progress for every challenge the route's owner has joined that
    this route could count toward (active on the route's creation date)."""
    on_date = (route.created_at or timezone.now()).date()

    participations = ChallengeUser.objects.filter(
        user=route.user,
        challenge__start_date__lte=on_date,
        challenge__end_date__gte=on_date,
    ).select_related("challenge")

    for cu in participations:
        challenge = cu.challenge
        if challenge.activity_type and challenge.activity_type != route.activity_type:
            continue
        recompute_progress(cu)


def recompute_progress_for_user(user_id) -> None:
    """Recompute progress for *all* of a user's challenge participations.

    Because progress is a pure count of qualifying routes, recomputing every
    participation on any route change (create, update, or delete) is the
    simplest way to stay idempotent and correct — a route can move in/out of a
    challenge window or activity type, and a deletion must lower progress again.
    """
    if not user_id:
        return
    participations = ChallengeUser.objects.filter(
        user_id=user_id
    ).select_related("challenge")
    for cu in participations:
        recompute_progress(cu)
