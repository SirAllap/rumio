"""Populate the database with realistic demo content.

Useful right after a fresh deploy so the app isn't an empty shell. Creates a
handful of public routes (with computed metrics + thumbnails), a couple of
secondary users who like/comment/follow, and two community challenges.

Idempotent: re-running won't duplicate. Pass --fresh to wipe demo data first.

    python manage.py seed_demo
    python manage.py seed_demo --fresh
"""
from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.challenges.models import Challenge
from apps.routes.models import Route
from apps.routes.serializers import attach_track_thumbnail
from apps.social.models import (
    Collection,
    Comment,
    Completion,
    ConditionReport,
    Follow,
    Like,
    Review,
)
from core.difficulty import calculate_difficulty
from core.geo import classify_route_type
from core.gpx import parse_gpx

User = get_user_model()

DEMO_USERS = [
    ("rumio_demo", "Rumio Demo", "demo@rumio.app"),
    ("trailblazer", "Alex Rivera", "alex@rumio.app"),
    ("summit_seeker", "Marta Ruiz", "marta@rumio.app"),
]

# Each route: (title, activity, description, [(lat, lon, ele_m), ...] anchors).
# Anchors are interpolated into a denser track so metrics are realistic.
ROUTES = [
    (
        "Sierra de Grazalema Loop",
        "hiking",
        "A classic limestone loop through the Grazalema natural park with "
        "sweeping ridge views.",
        [(36.760, -5.365, 820), (36.768, -5.352, 1010), (36.775, -5.340, 1180),
         (36.770, -5.330, 1240), (36.762, -5.338, 980), (36.758, -5.358, 840)],
    ),
    (
        "Guadalquivir Riverside Ride",
        "cycling",
        "Flat, fast riverside spin along the Guadalquivir — perfect for an "
        "easy evening ride.",
        [(37.376, -5.996, 8), (37.392, -6.001, 9), (37.410, -6.004, 7),
         (37.428, -6.000, 8), (37.445, -5.995, 9)],
    ),
    (
        "Mulhacén Summit Push",
        "hiking",
        "The big one: a demanding ascent to the highest peak in mainland Spain.",
        [(37.060, -3.320, 2500), (37.058, -3.314, 2780), (37.054, -3.311, 3050),
         (37.052, -3.308, 3300), (37.053, -3.305, 3479)],
    ),
    (
        "Doñana Coastal Trail Run",
        "trail_running",
        "Soft sand and pine forest along the edge of the Doñana wetlands.",
        [(36.930, -6.440, 5), (36.940, -6.448, 8), (36.952, -6.452, 6),
         (36.963, -6.449, 7), (36.972, -6.443, 5)],
    ),
    (
        "Ronda Gorge Circuit",
        "walking",
        "A scenic walk around the El Tajo gorge and the iconic Puente Nuevo.",
        [(36.742, -5.166, 720), (36.737, -5.168, 690), (36.733, -5.165, 660),
         (36.736, -5.160, 700), (36.741, -5.162, 730)],
    ),
    (
        "Montseny Massif Climb",
        "mountain_biking",
        "A lung-busting climb through the Montseny massif's beech woods to the "
        "ridge.",
        [(41.755, 2.420, 900), (41.760, 2.418, 1060), (41.766, 2.414, 1270),
         (41.772, 2.408, 1480), (41.778, 2.400, 1690)],
    ),
]


DEMO_TAGS = {
    "Sierra de Grazalema Loop": ["scenic", "forest", "wildlife"],
    "Guadalquivir Riverside Ride": ["paved", "river", "kid_friendly", "dog_friendly"],
    "Mulhacén Summit Push": ["mountain", "scenic", "no_shade"],
    "Doñana Coastal Trail Run": ["coastal", "wildlife", "forest"],
    "Ronda Gorge Circuit": ["scenic", "historic", "kid_friendly"],
    "Montseny Massif Climb": ["forest", "mountain", "scenic"],
}


def _interpolate(anchors, per_segment=12):
    """Densify anchor points into a smoother track (lat, lon, ele)."""
    pts = []
    for (a, b) in zip(anchors, anchors[1:], strict=False):
        for i in range(per_segment):
            t = i / per_segment
            pts.append((
                a[0] + (b[0] - a[0]) * t,
                a[1] + (b[1] - a[1]) * t,
                a[2] + (b[2] - a[2]) * t,
            ))
    pts.append(anchors[-1])
    return pts


def _build_gpx(name, anchors):
    pts = _interpolate(anchors)
    start = timezone.now() - timedelta(days=3)
    rows = []
    for i, (lat, lon, ele) in enumerate(pts):
        t = (start + timedelta(seconds=i * 35)).strftime("%Y-%m-%dT%H:%M:%SZ")
        rows.append(
            f'<trkpt lat="{lat:.6f}" lon="{lon:.6f}">'
            f"<ele>{ele:.1f}</ele><time>{t}</time></trkpt>"
        )
    pts_xml = "\n".join(rows)
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<gpx version="1.1" creator="rumio-seed" '
        'xmlns="http://www.topografix.com/GPX/1/1">\n'
        f"<trk><name>{name}</name><trkseg>\n{pts_xml}\n</trkseg></trk>\n</gpx>"
    )


class Command(BaseCommand):
    help = "Seed the database with demo users, routes, social activity and challenges."

    def add_arguments(self, parser):
        parser.add_argument(
            "--fresh",
            action="store_true",
            help="Delete existing demo users (and their data) before seeding.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        if options["fresh"]:
            usernames = [u[0] for u in DEMO_USERS]
            deleted, _ = User.objects.filter(username__in=usernames).delete()
            self.stdout.write(f"Removed existing demo data ({deleted} objects).")

        users = {}
        for username, name, email in DEMO_USERS:
            user, created = User.objects.get_or_create(
                username=username, defaults={"name": name, "email": email}
            )
            if created:
                user.set_unusable_password()
                user.save()
            users[username] = user
        owner = users["rumio_demo"]

        created_routes = []
        for title, activity, description, anchors in ROUTES:
            existing = Route.objects.filter(user=owner, title=title).first()
            if existing:
                # Free-tier disks are ephemeral, so a previously generated
                # thumbnail can be gone after a redeploy even though the DB row
                # remains — regenerate it from the stored geometry. Also refresh
                # when map-tile thumbnails are enabled so existing demo cards get
                # upgraded from the plain background to a real map.
                has_thumb = bool(existing.thumbnail) and existing.thumbnail.storage.exists(
                    existing.thumbnail.name
                )
                if (not has_thumb or settings.THUMBNAIL_TILES) and existing.path:
                    attach_track_thumbnail(existing, list(existing.path.coords))
                update_fields = []
                if not existing.route_type and existing.path:
                    existing.route_type = classify_route_type(list(existing.path.coords))
                    update_fields.append("route_type")
                if not existing.tags and title in DEMO_TAGS:
                    existing.tags = DEMO_TAGS[title]
                    update_fields.append("tags")
                if update_fields:
                    existing.save(update_fields=update_fields)
                continue
            gpx = _build_gpx(title, anchors)
            parsed = parse_gpx(SimpleUploadedFile(
                "seed.gpx", gpx.encode(), content_type="application/gpx+xml"
            ))
            route = Route.objects.create(
                user=owner,
                title=title,
                description=description,
                activity_type=activity,
                difficulty=calculate_difficulty(
                    parsed.elevation_gain_m, parsed.distance_km
                ),
                route_type=classify_route_type(list(parsed.path.coords)),
                tags=DEMO_TAGS.get(title, []),
                distance_km=parsed.distance_km,
                elevation_gain_m=parsed.elevation_gain_m,
                duration_min=parsed.duration_min,
                elevation_profile=parsed.elevation_profile,
                path=parsed.path,
                start_point=parsed.start_point,
                bbox=parsed.bbox,
                gpx_file=SimpleUploadedFile(
                    f"{title}.gpx", gpx.encode(),
                    content_type="application/gpx+xml",
                ),
                is_public=True,
            )
            attach_track_thumbnail(route, list(parsed.path.coords))
            created_routes.append(route)

        # Social activity: secondary users follow the demo owner, like a few
        # routes and leave a comment.
        fans = [users["trailblazer"], users["summit_seeker"]]
        for fan in fans:
            Follow.objects.get_or_create(follower=fan, following=owner)
        for route in Route.objects.filter(user=owner):
            for fan in fans:
                Like.objects.get_or_create(user=fan, route=route)
        first = Route.objects.filter(user=owner).order_by("id").first()
        if first and not Comment.objects.filter(route=first).exists():
            Comment.objects.create(
                user=users["trailblazer"], route=first,
                body="Did this last spring — the ridge section is unforgettable!",
            )

        # Star ratings + written reviews so routes show an aggregate rating.
        review_texts = {
            users["trailblazer"].id: "Well-marked and stunning views the whole way.",
            users["summit_seeker"].id: "Tougher than it looks — bring plenty of water.",
        }
        for idx, route in enumerate(Route.objects.filter(user=owner).order_by("id")):
            for offset, fan in enumerate(fans):
                rating = 5 - ((idx + offset) % 2)  # a mix of 4s and 5s
                Review.objects.get_or_create(
                    user=fan, route=route,
                    defaults={"rating": rating, "body": review_texts.get(fan.id, "")},
                )

        # Completion logbook entries so profiles show personal stats.
        today = timezone.now().date()
        for idx, route in enumerate(Route.objects.filter(user=owner).order_by("id")):
            for offset, fan in enumerate(fans):
                if (idx + offset) % 2 == 0 and not Completion.objects.filter(
                    user=fan, route=route
                ).exists():
                    Completion.objects.create(
                        user=fan,
                        route=route,
                        completed_on=today - timedelta(days=idx * 3 + offset),
                        note="" if offset else "Logged after a great outing.",
                    )

        # A couple of trail-condition reports on the first two routes.
        cond_routes = list(Route.objects.filter(user=owner).order_by("id")[:2])
        cond_data = [("muddy", "Boggy in places after the recent rain."),
                     ("good", "Clear and dry — great conditions today.")]
        for route, (st, note) in zip(cond_routes, cond_data, strict=False):
            if not route.conditions.exists():
                ConditionReport.objects.create(
                    user=users["summit_seeker"], route=route, status=st, note=note
                )

        # A curated collection so the Lists feature isn't empty on a fresh deploy.
        owner_routes = list(Route.objects.filter(user=owner).order_by("id"))
        if owner_routes:
            collection, _ = Collection.objects.get_or_create(
                owner=owner,
                name="Andalusian Favourites",
                defaults={
                    "description": "A handful of standout routes across the south.",
                    "is_public": True,
                },
            )
            for route in owner_routes[:3]:
                collection.routes.add(route)

        # Challenges.
        for title, activity, target, desc in [
            ("Summer Peaks", "hiking", 5,
             "Summit five hiking routes before the season ends."),
            ("100 km Club", "cycling", 3,
             "Log three cycling routes to join the century club."),
        ]:
            Challenge.objects.get_or_create(
                title=title,
                defaults={
                    "description": desc,
                    "activity_type": activity,
                    "target_count": target,
                    "start_date": today - timedelta(days=7),
                    "end_date": today + timedelta(days=60),
                },
            )

        self.stdout.write(self.style.SUCCESS(
            f"Seed complete: {Route.objects.filter(user=owner).count()} demo "
            f"routes, {len(DEMO_USERS)} users, "
            f"{Challenge.objects.count()} challenges."
        ))
