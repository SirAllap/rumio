"""What a route means for dogs, from OpenStreetMap (Overpass).

The same data the app shows on a route's "Con tus perros" card, condensed so
Explore can filter on it: water along the way, shade (woods), spots where you
must carry them (cattle grids, ladders, stiles), drops, roads, livestock, and
whether dogs are banned. Mirrors the app's ``trailPois.ts`` query; pure parsing
here is tested without network.
"""

from __future__ import annotations

import json
import math
import re
from datetime import date
from functools import lru_cache
from pathlib import Path

from core import osm

NO_DOG_TRAILS = Path(__file__).resolve().parent / "data" / "no_dog_trails.json"
#: A route is "on" a trail when this much of it runs within ON_TRAIL_M of it.
ON_TRAIL_M = 45
MIN_ON_TRAIL_M = 400

# Doñana: dogs banned, even on a leash, since 6 Nov 2026 (Orden 20 Oct 2026,
# BOJA 05/11/2026). Matched on the protected area's name.
DONANA_BAN_FROM = date(2026, 11, 6)

_R = 6_371_000.0


def _xy(lat0: float):
    k = math.cos(math.radians(lat0))

    def f(lng: float, lat: float) -> tuple[float, float]:
        return (math.radians(lng) * _R * k, math.radians(lat) * _R)

    return f


def _seg_dist(p, a, b) -> tuple[float, float]:
    """Distance from p to segment ab, and the fraction along it."""
    ax, ay = a
    bx, by = b
    px, py = p
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy
    t = 0.0 if L2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L2))
    qx, qy = ax + t * dx, ay + t * dy
    return math.hypot(px - qx, py - qy), t


def thin(coords: list[tuple[float, float]], step_m: float = 120, max_pts: int = 250):
    """Track (lng, lat) thinned to a point every ~step_m (max ``max_pts``)."""
    if len(coords) <= 2:
        return list(coords)
    proj = _xy(coords[0][1])
    out = [coords[0]]
    last = proj(*coords[0])
    for c in coords[1:]:
        p = proj(*c)
        if math.hypot(p[0] - last[0], p[1] - last[1]) >= step_m:
            out.append(c)
            last = p
    if out[-1] != coords[-1]:
        out.append(coords[-1])
    if len(out) > max_pts:
        k = math.ceil(len(out) / max_pts)
        out = [c for i, c in enumerate(out) if i % k == 0 or i == len(out) - 1]
    return out


#: How many points along the track we ask "what am I inside?".
INSIDE_SAMPLES = 9


_PINE_NAME = re.compile(r"pin(ar|o|os|sapo|sapar)\b", re.I)


def is_pine(tags: dict) -> bool:
    """A conifer wood (processionary caterpillars): by tags or by name ("Pinsapar")."""
    return (
        tags.get("leaf_type") == "needleleaved"
        or tags.get("wood") == "coniferous"
        or bool(_PINE_NAME.search(tags.get("name") or ""))
    )


def inside_at(pts: list[tuple[float, float]]) -> str:
    """``is_in`` at points spread along the track (lng, lat pairs).

    A path that runs *inside* a big wood never comes near the wood's outline, so
    the "around the track" search alone misses it (Majaceite, El Pinsapar…).
    """
    n = min(INSIDE_SAMPLES, len(pts))
    picks = pts[:1] if n <= 1 else [pts[round(i * (len(pts) - 1) / (n - 1))] for i in range(n)]
    return "".join(f"is_in({lat:.5f},{lng:.5f});" for lng, lat in picks)


def overpass_query(coords: list[tuple[float, float]]) -> str:
    pts = thin(coords)
    poly = ",".join(f"{lat:.5f},{lng:.5f}" for lng, lat in pts)
    slng, slat = coords[0]
    return f"""[out:json][timeout:90];
node(around:200,{poly})->.n;
(
node.n[amenity~"^(drinking_water|water_point|watering_place)$"];
node.n[natural=spring];
node.n[man_made=water_tap];
node.n[barrier~"^(cattle_grid|stile)$"];
node.n[ford=yes];
node.n[highway=ladder];
);
out body;
way(around:40,{poly})->.w;
(
way.w[waterway~"^(river|stream)$"];
way.w[natural=cliff];
way.w[highway~"^(trunk|primary|secondary)(_link)?$"];
way.w[railway~"^(rail|narrow_gauge|light_rail)$"];
way.w[highway=ladder];
way.w[highway=steps][ladder=yes];
way.w[highway][dog~"^(no|leashed)$"];
);
out tags geom;
rel(around:40,{poly})->.r;
(
way.w[natural~"^(wood|grassland)$"];
way.w[landuse~"^(forest|meadow|farmyard)$"];
rel.r[natural=wood];
rel.r[landuse=forest];
);
out tags;
is_in({slat:.5f},{slng:.5f})->.a;
area.a[boundary~"^(protected_area|national_park)$"];
out tags;
({inside_at(pts)})->.f;
area.f[~"^(natural|landuse)$"~"^(wood|forest)$"];
out tags;"""


def _norm(s: str) -> str:
    import unicodedata

    return "".join(
        c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn"
    )


def area_banned(name: str, dog_tag: str | None, today: date) -> bool:
    if dog_tag == "no":
        return True
    return "donana" in _norm(name) and today >= DONANA_BAN_FROM


def summarize(data: dict, coords: list[tuple[float, float]], today: date | None = None) -> dict:
    """Condense an Overpass answer for a track (lng, lat) into dog facts."""
    today = today or date.today()
    if len(coords) < 2:
        return {"water_km": [], "river_km": 0.0, "longest_dry_km": None, "shade": False,
                "pine": False, "pasture": False, "carry": 0, "cliffs": 0, "roads": 0,
                "banned": False, "area": None, "dog_no": False}
    proj = _xy(coords[0][1])
    track = [proj(*c) for c in coords]
    cum = [0.0]
    for a, b in zip(track, track[1:], strict=False):
        cum.append(cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    total_km = cum[-1] / 1000

    def locate(lng, lat) -> tuple[float, float]:
        """(metres along the track, metres off it)."""
        p = proj(lng, lat)
        best = (float("inf"), 0.0)
        for i in range(len(track) - 1):
            d, t = _seg_dist(p, track[i], track[i + 1])
            if d < best[0]:
                best = (d, cum[i] + t * (cum[i + 1] - cum[i]))
        return best[1], best[0]

    # Dense samples every ~25 m, to measure how long a way runs beside the path.
    samples: list[tuple[tuple[float, float], float]] = []
    for i in range(len(track) - 1):
        a, b = track[i], track[i + 1]
        seg = cum[i + 1] - cum[i]
        n = max(1, int(seg // 25))
        for k in range(n):
            t = k / n
            samples.append(((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), cum[i] + seg * t))

    def near_len(geom: list[dict], rng: float) -> list[float]:
        pts = [proj(g["lon"], g["lat"]) for g in geom]
        if len(pts) < 2:
            return []
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        bx0, bx1, by0, by1 = min(xs) - rng, max(xs) + rng, min(ys) - rng, max(ys) + rng
        hits = []
        for p, along in samples:
            if not (bx0 <= p[0] <= bx1 and by0 <= p[1] <= by1):
                continue
            if min(_seg_dist(p, pts[j], pts[j + 1])[0] for j in range(len(pts) - 1)) <= rng:
                hits.append(along)
        return hits

    water_m: list[float] = []
    carry = 0
    river_hits: set[int] = set()
    cliffs = roads = 0
    shade = pine = pasture = dog_no = False
    area = None
    banned = False

    for e in data.get("elements", []):
        t = e.get("tags") or {}
        typ = e.get("type")
        if typ == "node" and "lat" in e:
            along, off = locate(e["lon"], e["lat"])
            if t.get("barrier") in ("cattle_grid", "stile") or t.get("highway") == "ladder":
                if off <= 40:
                    carry += 1
                    # A cattle grid means there's livestock about.
                    pasture = pasture or t.get("barrier") == "cattle_grid"
            elif t.get("ford") == "yes":
                continue
            elif off <= 120:
                water_m.append(along)
        elif typ == "way" and e.get("geometry"):
            g = e["geometry"]
            if t.get("waterway") in ("river", "stream"):
                river_hits.update(int(a // 25) for a in near_len(g, 40))
            elif t.get("natural") == "cliff":
                cliffs += 1 if near_len(g, 30) else 0
            elif t.get("railway") or re.match(r"^(trunk|primary|secondary)(_link)?$", t.get("highway", "")):
                roads += 1 if near_len(g, 15) else 0
            elif t.get("highway") == "ladder" or t.get("ladder") == "yes":
                carry += 1 if near_len(g, 15) else 0
            elif t.get("dog") == "no":
                dog_no = dog_no or bool(near_len(g, 25))
        elif typ in ("way", "relation"):
            if t.get("natural") == "wood" or t.get("landuse") == "forest":
                shade = True
                if is_pine(t):
                    pine = True
            elif t.get("landuse") in ("meadow", "farmyard") or t.get("natural") == "grassland":
                if t.get("meadow") == "pasture" or t.get("landuse") == "farmyard":
                    pasture = True
        elif typ == "area" and (t.get("natural") == "wood" or t.get("landuse") == "forest"):
            # A wood the path runs through (found by is_in, see inside_at).
            shade = True
            if is_pine(t):
                pine = True
        elif typ == "area" and t.get("name") and area is None:
            area = t["name"]
            banned = area_banned(area, t.get("dog"), today)

    river_km = round(len(river_hits) * 25 / 1000, 1)
    # Longest stretch without water: fountains are points, river samples cover 25 m each.
    wet = sorted(water_m + [h * 25 for h in river_hits])
    longest, prev = 0.0, 0.0
    for w in wet + [cum[-1]]:
        longest = max(longest, w - prev)
        prev = max(prev, w)
    longest_km = round(longest / 1000, 1)
    return {
        "water_km": sorted({round(m / 1000, 1) for m in water_m}),
        "river_km": river_km,
        "longest_dry_km": longest_km if longest_km >= 3 else None,
        "total_km": round(total_km, 1),
        "shade": shade,
        "pine": pine,
        "pasture": pasture,
        "carry": carry,
        "cliffs": cliffs,
        "roads": roads,
        "banned": banned,
        "dog_no": dog_no,
        "area": area,
    }


@lru_cache(maxsize=1)
def _no_dog_trails() -> tuple[str, list[dict]]:
    data = json.loads(NO_DOG_TRAILS.read_text(encoding="utf-8"))
    return data["source"], data["trails"]


def official_ban(coords: list[tuple[float, float]]) -> dict | None:
    """The official trail closed to dogs that this track (lng, lat) follows, if any.

    The map rarely marks these, so they're kept by hand: crossing one, or
    sharing its car park, isn't enough; you have to walk a good bit of it.
    """
    if len(coords) < 2:
        return None
    source, trails = _no_dog_trails()
    proj = _xy(coords[0][1])
    track = [proj(c[0], c[1]) for c in coords]
    xs, ys = [p[0] for p in track], [p[1] for p in track]
    for trail in trails:
        lines = [[proj(*c) for c in line] for line in trail["lines"]]
        flat = [p for line in lines for p in line]
        if (
            min(xs) > max(p[0] for p in flat) + ON_TRAIL_M
            or max(xs) < min(p[0] for p in flat) - ON_TRAIL_M
            or min(ys) > max(p[1] for p in flat) + ON_TRAIL_M
            or max(ys) < min(p[1] for p in flat) - ON_TRAIL_M
        ):
            continue
        on = 0.0
        for a, b in zip(track, track[1:], strict=False):
            length = math.hypot(b[0] - a[0], b[1] - a[1])
            steps = max(1, round(length / 50))
            for k in range(steps):
                t = (k + 0.5) / steps
                mid = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
                if any(
                    _seg_dist(mid, line[i], line[i + 1])[0] <= ON_TRAIL_M
                    for line in lines
                    for i in range(len(line) - 1)
                ):
                    on += length / steps
            if on >= MIN_ON_TRAIL_M:
                return {"trail": trail["name"], "source": source}
    return None


def flags(summary: dict) -> dict:
    """The indexed columns Explore filters on."""
    has_water = bool(summary.get("water_km")) or (summary.get("river_km") or 0) >= 0.2
    return {
        "dog_water": has_water and not summary.get("longest_dry_km"),
        "dog_shade": bool(summary.get("shade")),
        "dog_blockers": int(summary.get("carry") or 0),
        "dog_banned": bool(summary.get("banned") or summary.get("official_ban")),
    }


def dog_info_for(coords: list[tuple[float, float]], today: date | None = None, **fetch_kw) -> dict:
    """Network: run the query for a track and summarise it."""
    data = osm.fetch_overpass(overpass_query(coords), **fetch_kw)
    summary = summarize(data, coords, today)
    summary["official_ban"] = official_ban(coords)
    return summary
