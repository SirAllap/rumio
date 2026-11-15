#!/usr/bin/env python3
"""Build a detailed, Rumio-ready GPX of an official/marked trail from OpenStreetMap.

This is the recipe used for the Majaceite trail (El Bosque – Benamahoma):

1. Take the trail's OSM route relation (signposted "lwn"/"rwn" routes are
   usually mapped by the land authority) — find its id on openstreetmap.org or
   with --search "name" --bbox ... (needs overpass-api.de).
2. Download it with the OSM API (relation/<id>/full), stitch its ways in
   member order into one line (flipping ways as needed), and orient it from the
   end you choose (--start-near lat,lon).
3. Add altitude for every point from Open-Meteo (Copernicus DEM, 90 m) and
   smooth it (moving average) — raw DEM in narrow valleys exaggerates the climb.
4. Collect points of interest within --poi-radius metres of the trail from the
   OSM map data: springs, drinking water, viewpoints, information boards,
   museums, mills, attractions, shelters, picnic sites… plus every bridge /
   boardwalk on the route itself (numbered in walking order).
5. Write GPX 1.1 with metadata (distance, climb, estimated times at a normal
   pace with 20 % for breaks — the same model as the app), one <wpt> per
   point and the smoothed track.

Only the Python standard library is used.

Examples:
  python3 make_route_gpx.py --relation 10364058 --start-near 36.7617,-5.5065 \\
      --name "Sendero del río Majaceite (El Bosque – Benamahoma)" -o majaceite.gpx
  python3 make_route_gpx.py --search "Majaceite" --bbox -5.52,36.74,-5.45,36.78 -o out.gpx

Network hosts used: api.openstreetmap.org, api.open-meteo.com (and
overpass-api.de only for --search).
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
import urllib.parse
import urllib.error
import urllib.request

UA = "rumio-route-gpx/1.0 (+https://github.com/SirAllap/rumio)"

# OSM tags that make a node worth a waypoint, with a Spanish label.
POI_RULES = [
    (("natural", "spring"), "Fuente / manantial"),
    (("amenity", "drinking_water"), "Agua potable"),
    (("amenity", "fountain"), "Fuente"),
    (("tourism", "viewpoint"), "Mirador"),
    (("tourism", "museum"), "Museo"),
    (("tourism", "attraction"), "Lugar de interés"),
    (("tourism", "picnic_site"), "Merendero"),
    (("amenity", "shelter"), "Refugio"),
    (("historic", None), "Patrimonio"),
    (("man_made", "watermill"), "Molino"),
    (("waterway", "waterfall"), "Cascada"),
    (("tourism", "information"), "Información"),
]


def get_json(url: str, data: bytes | None = None, tries: int = 6):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            last = e
            # Rate limited (Open-Meteo / Overpass): wait properly before retrying.
            time.sleep(20 * (i + 1) if e.code == 429 else 3 * (i + 1))
        except Exception as e:  # network hiccups: back off and retry
            last = e
            time.sleep(3 * (i + 1))
    raise SystemExit(f"Request failed: {url[:120]}… ({last})")


def hav(a, b) -> float:
    """Metres between (lon, lat) pairs."""
    r = 6371000
    l1, l2 = math.radians(a[1]), math.radians(b[1])
    dl = math.radians(b[0] - a[0])
    h = math.sin((l2 - l1) / 2) ** 2 + math.cos(l1) * math.cos(l2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def search_relation(name: str, bbox: str) -> int:
    w, s, e, n = bbox.split(",")
    q = f'[out:json][timeout:25];relation["route"~"hiking|foot|walking"]["name"~"{name}",i]({s},{w},{n},{e});out tags;'
    d = get_json("https://overpass-api.de/api/interpreter", urllib.parse.urlencode({"data": q}).encode())
    rels = d.get("elements", [])
    if not rels:
        raise SystemExit("No route relation found; try a wider --bbox or another name.")
    for r in rels:
        t = r.get("tags", {})
        print(f"  found {r['id']}: {t.get('name')} ({t.get('ref', '')}, {t.get('distance', '?')} km)", file=sys.stderr)
    return rels[0]["id"]


def stitch(full: dict):
    els = full["elements"]
    nodes = {e["id"]: (e["lon"], e["lat"]) for e in els if e["type"] == "node"}
    ways = {e["id"]: e for e in els if e["type"] == "way"}
    rel = next(e for e in els if e["type"] == "relation")
    seq = [m["ref"] for m in rel["members"] if m["type"] == "way" and m["ref"] in ways]
    line = list(ways[seq[0]]["nodes"])
    if len(seq) > 1:
        nxt = ways[seq[1]]["nodes"]
        if line[0] in (nxt[0], nxt[-1]):
            line.reverse()
    gaps = 0
    for wid in seq[1:]:
        w = ways[wid]["nodes"]
        if w[0] == line[-1]:
            line += w[1:]
        elif w[-1] == line[-1]:
            line += list(reversed(w))[1:]
        else:
            gaps += 1
            # jump to the closer end of the next way
            a, b = nodes[w[0]], nodes[w[-1]]
            line += w if hav(nodes[line[-1]], a) <= hav(nodes[line[-1]], b) else list(reversed(w))
    if gaps:
        print(f"  warning: {gaps} gap(s) between ways (route not continuous in OSM)", file=sys.stderr)
    pts = [nodes[n] for n in line]
    bridges = []
    for wid in seq:
        t = ways[wid].get("tags", {})
        if t.get("bridge"):
            ns = [nodes[n] for n in ways[wid]["nodes"]]
            bridges.append((ns[len(ns) // 2], "Pasarela de madera" if t["bridge"] == "boardwalk" else "Puente sobre el río"))
    return rel.get("tags", {}), pts, bridges


CACHE = os.path.join(os.path.expanduser("~"), ".cache", "rumio-route-gpx-elev.json")


def elevations(pts):
    # Cache by rounded coordinate: re-running for the same trail costs nothing
    # (Open-Meteo rate-limits quickly).
    try:
        cache = json.load(open(CACHE))
    except Exception:
        cache = {}
    key = lambda p: f"{p[1]:.5f},{p[0]:.5f}"
    missing = [p for p in pts if key(p) not in cache]
    for i in range(0, len(missing), 100):
        b = missing[i : i + 100]
        url = "https://api.open-meteo.com/v1/elevation?" + urllib.parse.urlencode(
            {"latitude": ",".join(f"{p[1]:.6f}" for p in b), "longitude": ",".join(f"{p[0]:.6f}" for p in b)}
        )
        for p, e in zip(b, get_json(url)["elevation"]):
            cache[key(p)] = e
        time.sleep(1.5)  # be gentle with the free API
    try:
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        json.dump(cache, open(CACHE, "w"))
    except Exception:
        pass
    return [cache[key(p)] for p in pts]


def _elevations_uncached(pts):
    out = []
    for i in range(0, len(pts), 100):
        b = pts[i : i + 100]
        url = "https://api.open-meteo.com/v1/elevation?" + urllib.parse.urlencode(
            {"latitude": ",".join(f"{p[1]:.6f}" for p in b), "longitude": ",".join(f"{p[0]:.6f}" for p in b)}
        )
        out += get_json(url)["elevation"]
        time.sleep(1.5)  # be gentle with the free API
    return out


def smooth(vals, win=6):
    return [sum(vals[max(0, i - win) : i + win + 1]) / len(vals[max(0, i - win) : i + win + 1]) for i in range(len(vals))]


def climb(vals, th=3.0):
    up = down = 0.0
    ref = vals[0]
    for v in vals:
        if v - ref >= th:
            up += v - ref
            ref = v
        elif ref - v >= th:
            down += ref - v
            ref = v
    return up, down


def nearby_pois(pts, radius):
    lons = [p[0] for p in pts]
    lats = [p[1] for p in pts]
    pad = radius / 90000
    bbox = f"{min(lons)-pad:.5f},{min(lats)-pad:.5f},{max(lons)+pad:.5f},{max(lats)+pad:.5f}"
    d = get_json(f"https://api.openstreetmap.org/api/0.6/map.json?bbox={bbox}")
    found = []
    for e in d["elements"]:
        if e["type"] != "node" or "tags" not in e:
            continue
        t = e["tags"]
        label = None
        for (k, v), lab in POI_RULES:
            if k in t and (v is None or t[k] == v):
                label = lab
                break
        if not label:
            continue
        if t.get("information") == "route_marker":
            continue  # waymarks: too many, not useful as alerts
        p = (e["lon"], e["lat"])
        if min(hav(p, q) for q in pts) > radius:
            continue
        if t.get("tourism") == "information":
            if not t.get("name"):
                continue  # unnamed guideposts add noise, not information
            if t.get("information") in ("board", "map"):
                found.append((p, f"Panel: {t['name'].rstrip('.')}", "Panel informativo"))
                continue
        name = t.get("name") or label
        found.append((p, name, label))
    # Merge duplicates: same name (case/accents/punctuation-insensitive) within
    # 200 m, or the same kind of thing within 40 m.
    def norm(x: str) -> str:
        import unicodedata

        x = unicodedata.normalize("NFD", x.lower())
        return "".join(c for c in x if c.isalnum())

    out = []
    for p, name, label in found:
        if any(
            (norm(name) == norm(n2) and hav(p, p2) < 200) or (label == l2 and hav(p, p2) < 40)
            for p2, n2, l2 in out
        ):
            continue
        out.append((p, name, label))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--relation", type=int)
    ap.add_argument("--search")
    ap.add_argument("--bbox", help="west,south,east,north (for --search)")
    ap.add_argument("--start-near", help="lat,lon of the end to start from")
    ap.add_argument("--name")
    ap.add_argument("--poi-radius", type=float, default=150)
    ap.add_argument("-o", "--output", required=True)
    a = ap.parse_args()

    rel_id = a.relation or search_relation(a.search, a.bbox)
    full = get_json(f"https://api.openstreetmap.org/api/0.6/relation/{rel_id}/full.json")
    tags, pts, bridges = stitch(full)
    if a.start_near:
        la, lo = (float(x) for x in a.start_near.split(","))
        if hav((lo, la), pts[-1]) < hav((lo, la), pts[0]):
            pts.reverse()
    cum = [0.0]
    for i in range(1, len(pts)):
        cum.append(cum[-1] + hav(pts[i - 1], pts[i]))
    ele = smooth(elevations(pts))
    up, down = climb(ele)
    km = cum[-1] / 1000
    moving = (km / 4.2 + up / 500 + down / 1000) * 60

    def along(p):
        i = min(range(len(pts)), key=lambda j: hav(p, pts[j]))
        return cum[i]

    wpts = []
    for p, name, label in nearby_pois(pts, a.poi_radius):
        wpts.append((along(p), p, name, label if label != name else ""))
    seen = []
    n = 0
    for p, kind in sorted(bridges, key=lambda b: along(b[0])):
        d = along(p)
        if any(abs(d - s) < 120 for s in seen):
            continue
        seen.append(d)
        if kind.startswith("Puente"):
            n += 1
            kind = f"{kind} ({n})"
        wpts.append((d, p, kind, ""))
    wpts.append((0, pts[0], "Inicio", ""))
    wpts.append((cum[-1], pts[-1], "Final", ""))
    wpts.sort()

    name = a.name or tags.get("name", f"Ruta {rel_id}")
    esc = lambda s: s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    desc = (
        f"{tags.get('name', '')} ({tags.get('ref', '')}, {tags.get('operator', 'OSM')}). Trazado de OpenStreetMap (ODbL). "
        f"{km:.1f} km, +{up:.0f} m / −{down:.0f} m. Ritmo normal: {moving:.0f} min en movimiento, "
        f"{moving*1.2:.0f} min con paradas. Alturas: Open-Meteo (Copernicus DEM)."
    )
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<gpx version="1.1" creator="Rumio route-gpx (OpenStreetMap + Open-Meteo)" xmlns="http://www.topografix.com/GPX/1/1">',
           f"  <metadata><name>{esc(name)}</name><desc>{esc(desc)}</desc></metadata>"]
    for _, p, nm, ds in wpts:
        out.append(f'  <wpt lat="{p[1]:.6f}" lon="{p[0]:.6f}"><name>{esc(nm)}</name>' + (f"<desc>{esc(ds)}</desc>" if ds else "") + "</wpt>")
    out.append(f"  <trk><name>{esc(name)}</name><trkseg>")
    for p, e in zip(pts, ele):
        out.append(f'    <trkpt lat="{p[1]:.7f}" lon="{p[0]:.7f}"><ele>{e:.1f}</ele></trkpt>')
    out.append("  </trkseg></trk>\n</gpx>\n")
    open(a.output, "w", encoding="utf-8").write("\n".join(out))
    print(f"{a.output}: {km:.2f} km, +{up:.0f}/−{down:.0f} m, {len(wpts)} waypoints, ~{moving*1.2:.0f} min with breaks", file=sys.stderr)


if __name__ == "__main__":
    main()
