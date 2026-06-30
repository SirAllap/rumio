"""Account-lifecycle services: anonymize-on-delete and data export.

Deleting an account **anonymizes the identity** rather than removing the row, so
the user's public contributions (routes, comments) survive but are de-authored —
they no longer point at a real person. This keeps shared trails useful to the
community while satisfying the "delete my account" requirement.
"""

from django.utils import timezone


def anonymize_user(user) -> None:
    """Scrub a user's personal data in place and cut off their sessions.

    - Identity fields (username, email, name, bio, avatar) are replaced with
      non-identifying placeholders; the row is kept so routes/comments stay
      de-authored rather than cascade-deleting.
    - The account is deactivated and its password made unusable, so it can never
      be signed into again.
    - Linked social accounts are removed and all refresh tokens blacklisted, so
      existing sessions can't mint new access tokens.
    """
    uid = user.pk

    # Drop the avatar file from storage where possible (best-effort).
    if user.avatar:
        try:
            user.avatar.delete(save=False)
        except Exception:  # pragma: no cover - storage backend specific
            pass

    user.is_active = False
    user.username = f"deleted_{uid}"
    user.email = f"deleted_{uid}@deleted.invalid"
    user.email_verified = False
    user.name = ""
    user.bio = ""
    user.avatar = None
    user.is_premium = False
    user.premium_until = None
    user.set_unusable_password()
    user.save()

    user.social_accounts.all().delete()
    blacklist_user_tokens(user)


def blacklist_user_tokens(user) -> None:
    """Blacklist all of a user's outstanding refresh tokens so existing sessions
    can't mint new access tokens. Used by account deletion AND moderator
    suspension — without it, setting is_active=False only blocks fresh logins,
    not a still-valid refresh token."""
    from rest_framework_simplejwt.token_blacklist.models import (
        BlacklistedToken,
        OutstandingToken,
    )

    for token in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=token)


def export_user_data(user) -> dict:
    """Build a portable JSON archive of a user's data (GDPR data portability).

    Includes the profile plus the user's own routes, completions, comments and
    collections. File blobs are referenced by name, not embedded.
    """
    from apps.routes.models import Route
    from apps.social.models import Collection, Comment, Completion

    profile = {
        "id": user.pk,
        "username": user.username,
        "email": user.email,
        "name": user.name,
        "bio": user.bio,
        "email_verified": user.email_verified,
        "is_premium": user.has_premium,
        "premium_until": _iso(user.premium_until),
        "created_at": _iso(user.created_at),
    }

    routes = [
        {
            "id": r.id,
            "title": r.title,
            "description": r.description,
            "activity_type": r.activity_type,
            "difficulty": r.difficulty,
            "route_type": r.route_type,
            "distance_km": r.distance_km,
            "elevation_gain_m": r.elevation_gain_m,
            "duration_min": r.duration_min,
            "is_public": r.is_public,
            "gpx_file": r.gpx_file.name if r.gpx_file else None,
            "created_at": _iso(r.created_at),
        }
        for r in Route.objects.filter(user=user).order_by("id")
    ]

    completions = [
        {
            "route_id": c.route_id,
            "completed_on": _iso(c.completed_on),
            "note": c.note,
            "created_at": _iso(c.created_at),
        }
        for c in Completion.objects.filter(user=user).order_by("id")
    ]

    comments = [
        {
            "route_id": c.route_id,
            "body": c.body,
            "created_at": _iso(c.created_at),
        }
        for c in Comment.objects.filter(user=user).order_by("id")
    ]

    collections = [
        {
            "id": col.id,
            "name": col.name,
            "description": col.description,
            "is_public": col.is_public,
            "route_ids": list(col.routes.values_list("id", flat=True)),
            "created_at": _iso(col.created_at),
        }
        for col in Collection.objects.filter(owner=user).order_by("id")
    ]

    return {
        "exported_at": timezone.now().isoformat(),
        "profile": profile,
        "routes": routes,
        "completions": completions,
        "comments": comments,
        "collections": collections,
    }


def _iso(value):
    """ISO-format a date/datetime, passing through None."""
    return value.isoformat() if value is not None else None
