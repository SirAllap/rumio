"""Build a KML document from a route's track.

KML opens in Google Earth, Maps, Gaia GPS, OsmAnd and most mapping tools, so
exposing it alongside GPX lets people take Rumio routes anywhere.
"""
from __future__ import annotations


def _xml_escape(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def build_kml(name, coords, elevations=None, description="") -> str:
    """Build a KML 2.2 document with a single LineString placemark.

    coords: iterable of (lng, lat). elevations: optional metres aligned to
    coords (KML coordinate tuples are ``lng,lat,ele``).
    """
    points = []
    for i, (lng, lat) in enumerate(coords):
        ele = 0.0
        if elevations and i < len(elevations) and elevations[i] is not None:
            ele = float(elevations[i])
        points.append(f"{lng:.6f},{lat:.6f},{ele:.1f}")
    coord_text = " ".join(points)
    safe_name = _xml_escape(str(name or "route"))
    safe_desc = _xml_escape(str(description or ""))
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<kml xmlns="http://www.opengis.net/kml/2.2">\n'
        "  <Document>\n"
        f"    <name>{safe_name}</name>\n"
        "    <Style id=\"rumioTrack\">\n"
        "      <LineStyle><color>ff15803d</color><width>4</width></LineStyle>\n"
        "    </Style>\n"
        "    <Placemark>\n"
        f"      <name>{safe_name}</name>\n"
        f"      <description>{safe_desc}</description>\n"
        "      <styleUrl>#rumioTrack</styleUrl>\n"
        "      <LineString>\n"
        "        <tessellate>1</tessellate>\n"
        f"        <coordinates>{coord_text}</coordinates>\n"
        "      </LineString>\n"
        "    </Placemark>\n"
        "  </Document>\n"
        "</kml>\n"
    )
