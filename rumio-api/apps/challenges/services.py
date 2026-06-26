"""Challenge progress logic."""
from __future__ import annotations

from django.db.models import F
from django.utils import timezone

from .models import ChallengeUser


def update_progress_for_route(route) -> None:
    """Advance the route owner's progress on every challenge they've joined
    that this route counts toward.

    A route counts when the challenge is active on the route's creation date and
    the activity type matches (challenges with a blank activity_type accept any).
    The increment uses an atomic ``F()`` update so concurrent uploads can't lose
    a count.
    """
    created = route.created_at or timezone.now()
    on_date = created.date()

    participations = ChallengeUser.objects.filter(
        user=route.user,
        completed_at__isnull=True,
        challenge__start_date__lte=on_date,
        challenge__end_date__gte=on_date,
    ).select_related("challenge")

    for cu in participations:
        challenge = cu.challenge
        if challenge.activity_type and challenge.activity_type != route.activity_type:
            continue
        # Atomic increment, then re-read to decide completion.
        ChallengeUser.objects.filter(pk=cu.pk).update(progress=F("progress") + 1)
        cu.refresh_from_db(fields=["progress"])
        if cu.progress >= challenge.target_count:
            ChallengeUser.objects.filter(pk=cu.pk, completed_at__isnull=True).update(
                completed_at=timezone.now()
            )
