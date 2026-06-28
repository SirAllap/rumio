"""Achievement badges computed from a user's activity.

Badges are derived on the fly from aggregate stats — there's no separate
state to keep in sync, and the catalog can grow without data migrations.
Each badge has a ``metric`` (a key in the stats dict passed to
:func:`compute_badges`) and a ``threshold`` to reach.
"""
from __future__ import annotations

# Ordered tiers per metric. ``icon`` values are emoji so every client can
# render them without bundling an icon set.
BADGES: list[dict] = [
    # Routes completed (logbook milestones).
    {"slug": "first_steps", "name": "First Steps", "icon": "👟",
     "metric": "routes_completed", "threshold": 1,
     "description": "Logged your first completed route."},
    {"slug": "trailblazer", "name": "Trailblazer", "icon": "🥾",
     "metric": "routes_completed", "threshold": 5,
     "description": "Completed 5 routes."},
    {"slug": "explorer", "name": "Explorer", "icon": "🧭",
     "metric": "routes_completed", "threshold": 25,
     "description": "Completed 25 routes."},
    {"slug": "pathfinder", "name": "Pathfinder", "icon": "🗺️",
     "metric": "routes_completed", "threshold": 50,
     "description": "Completed 50 routes."},

    # Distance covered (km, summed over completions).
    {"slug": "half_century", "name": "Half Century", "icon": "📏",
     "metric": "total_distance_km", "threshold": 50,
     "description": "Logged 50 km of routes."},
    {"slug": "centurion", "name": "Centurion", "icon": "💯",
     "metric": "total_distance_km", "threshold": 100,
     "description": "Logged 100 km of routes."},
    {"slug": "long_hauler", "name": "Long Hauler", "icon": "🛣️",
     "metric": "total_distance_km", "threshold": 500,
     "description": "Logged 500 km of routes."},

    # Elevation gained (m, summed over completions).
    {"slug": "hill_climber", "name": "Hill Climber", "icon": "⛰️",
     "metric": "total_elevation_m", "threshold": 1000,
     "description": "Climbed 1,000 m in total."},
    {"slug": "peak_bagger", "name": "Peak Bagger", "icon": "🏔️",
     "metric": "total_elevation_m", "threshold": 5000,
     "description": "Climbed 5,000 m in total."},
    {"slug": "sky_walker", "name": "Sky Walker", "icon": "🚀",
     "metric": "total_elevation_m", "threshold": 10000,
     "description": "Climbed 10,000 m in total."},

    # Routes contributed to the community.
    {"slug": "mapmaker", "name": "Mapmaker", "icon": "✏️",
     "metric": "routes_created", "threshold": 1,
     "description": "Shared your first route."},
    {"slug": "cartographer", "name": "Cartographer", "icon": "📐",
     "metric": "routes_created", "threshold": 10,
     "description": "Shared 10 routes."},

    # Breadth and social reach.
    {"slug": "all_rounder", "name": "All-Rounder", "icon": "🌟",
     "metric": "activity_types", "threshold": 3,
     "description": "Completed routes across 3 activity types."},
    {"slug": "crowd_favourite", "name": "Crowd Favourite", "icon": "❤️",
     "metric": "followers", "threshold": 10,
     "description": "Reached 10 followers."},
]


def compute_badges(stats: dict) -> list[dict]:
    """Return every badge annotated with earned state and progress.

    ``stats`` must provide each badge ``metric`` as a numeric value; missing
    keys are treated as 0.
    """
    result = []
    for badge in BADGES:
        current = stats.get(badge["metric"], 0) or 0
        target = badge["threshold"]
        result.append({
            "slug": badge["slug"],
            "name": badge["name"],
            "icon": badge["icon"],
            "description": badge["description"],
            "earned": current >= target,
            "progress": min(round(current, 1), target),
            "target": target,
        })
    return result
