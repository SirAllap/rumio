"""Photos for a route's points of interest, found on the internet.

Two sources, both honest about where each photo comes from:

* **Wikimedia Commons** — free-licensed photos geotagged within a short radius
  of the point. We store the image URLs with the author and licence, which the
  app shows under each photo (the licences require it).
* **Google Maps** — for points that are a real named place (a waterfall, a
  viewpoint, a hermitage…) we store only the Google *place id* (Google allows
  keeping that indefinitely); the phone asks Google for that place's photos when
  it shows them, with the photographers' names, as Google's terms require.

Generic trail notes ("Mitad de la ida", "Aparcamiento", "Enlace con camino…")
never get a Google match: their names say nothing about a place.
"""
from __future__ import annotations

import html
import json
import math
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

from core.osm import USER_AGENT

COMMONS_API = "https://commons.wikimedia.org/w/api.php"
PLACES_TEXT = "https://places.googleapis.com/v1/places:searchText"

#: Photos taken this close to the point are photos *of* it (or of what you see
#: standing there). A named place (a waterfall, a gorge) is often photographed
#: from a bit further away.
COMMONS_RADIUS_M = 120
COMMONS_RADIUS_NAMED_M = 250
COMMONS_MAX = 4
#: A Google place counts as the same point only this close, and with a shared
#: meaningful word in the name.
PLACE_MAX_M = 400

_RETRY = {429, 500, 502, 503, 504}

# Commons geotags also cover satellite pictures, maps, coats of arms, scans…
_JUNK = re.compile(
    r"\b(iss\d|view of earth|sentinel|landsat|mapa|map|plano|escudo|coat of arms|"
    r"logo|bandera|flag|diagram|svg|pdf|tiff?|djvu|ortofoto|orthophoto)\b",
    re.I,
)
_PHOTO_MIME = {"image/jpeg", "image/png", "image/webp"}

# Words that describe a trail moment, not a place: a name made only of these
# (plus numbers) gets no Google match.
_GENERIC = {
    "aparcamiento", "parking", "aparcar", "inicio", "final", "fin", "salida",
    "llegada", "mitad", "ida", "vuelta", "regreso", "enlace", "camino", "ancho",
    "senda", "sendero", "pista", "cruce", "desvio", "bifurcacion", "tramo",
    "antiguo", "nuevo", "carretera", "km", "punto", "giro", "subida", "bajada",
    "descenso", "ascenso", "zona", "paso", "vadeo", "rocas", "piedras", "aqui",
    "girar", "derecha", "izquierda", "recto", "continua", "sigue", "rio",
    "arroyo", "fuente", "puente", "valla", "cancela", "portillo", "puerta",
    "pared", "cuesta", "llano", "orilla", "margen", "agua", "sombra", "descanso",
    "comer", "parada", "nacimiento", "panel", "pasarela", "madera", "medio", "sobre", "mirador", "cascada", "ermita", "cueva", "presa",
    "embalse", "molino", "castillo", "iglesia", "playa", "cala", "pico", "cima",
    "cumbre", "collado", "puerto", "garganta", "charca", "poza", "salto",
}
_STOP = {"de", "del", "la", "el", "los", "las", "y", "a", "al", "en", "por", "con", "o", "e"}


class PhotoSourceError(Exception):
    pass


def _norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.lower())
    return "".join(c for c in text if not unicodedata.combining(c))


def words(name: str) -> set[str]:
    """Lower-case, accent-free words of a name, without stop words or numbers."""
    name = re.sub(r"\(.*?\)", " ", name)  # "(antiguo tramo N-433, km 43)"
    return {w for w in re.findall(r"[a-zñ]+", _norm(name)) if len(w) > 2 and w not in _STOP}


def place_words(name: str) -> set[str]:
    """The proper nouns that make a name a *place* ("lobo" in "Cascada Salto del Lobo").

    Only capitalised words count: "Puente sobre el río" or "Pasarela de madera"
    describe a spot, they don't name one.
    """
    name = re.sub(r"\(.*?\)", " ", name)
    out = set()
    for raw in re.findall(r"[^\W\d_]+", name):
        if not raw[0].isupper():
            continue
        w = _norm(raw)
        if len(w) > 2 and w not in _STOP and w not in _GENERIC:
            out.add(w)
    return out


def is_named_place(name: str) -> bool:
    return bool(place_words(name))


def distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _strip_html(value: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", value or ""))).strip()


def _fetch_json(req: urllib.request.Request, attempts: int = 4, sleep=time.sleep) -> dict:
    last: Exception | None = None
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                return json.loads(res.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code not in _RETRY or attempt == attempts - 1:
                break
            after = exc.headers.get("Retry-After") if exc.headers else None
            sleep(min(float(after), 60.0) if after and after.isdigit() else 5.0 * 2**attempt)
        except (urllib.error.URLError, TimeoutError, ValueError) as exc:
            last = exc
            if attempt == attempts - 1:
                break
            sleep(3.0 * 2**attempt)
    raise PhotoSourceError(str(last))


def _commons(params: dict, sleep=time.sleep) -> dict:
    query = urllib.parse.urlencode({**params, "format": "json", "formatversion": 2})
    req = urllib.request.Request(f"{COMMONS_API}?{query}", headers={"User-Agent": USER_AGENT})
    return _fetch_json(req, sleep=sleep)


#: Wikimedia only renders thumbnails at standard widths (20, 40, 60, 120, 250,
#: 330, 500, 960, 1280…); any other width is an HTTP 400.
FULL_WIDTH = 1280
THUMB_WIDTH = 330


def commons_thumb(url: str) -> str:
    """Small version of a 1280 px Commons thumbnail URL (unchanged otherwise)."""
    return url.replace(f"/{FULL_WIDTH}px-", f"/{THUMB_WIDTH}px-")


def pick_commons(candidates: list[dict], name: str, limit: int = COMMONS_MAX) -> list[dict]:
    """Keep real photos, closest first, preferring ones whose title names the place.

    ``candidates``: dicts with title, dist, mime, width, height, url, thumb,
    artist, license, page.
    """
    wanted = place_words(name)
    keep = []
    for c in candidates:
        title = c.get("title", "")
        if c.get("mime") not in _PHOTO_MIME or _JUNK.search(_norm(title)):
            continue
        if min(c.get("width") or 0, c.get("height") or 0) < 400:
            continue
        named = bool(wanted & words(title))
        keep.append((0 if named else 1, c.get("dist", 0), c))
    keep.sort(key=lambda t: (t[0], t[1]))
    out = []
    for _named, dist, c in keep[:limit]:
        out.append(
            {
                "source": "commons",
                "url": c["url"],
                "thumb": c.get("thumb") or c["url"],
                "author": c.get("artist") or "",
                "license": c.get("license") or "",
                "page": c.get("page") or "",
                "dist_m": int(round(dist)),
            }
        )
    return out


def commons_photos(lat: float, lon: float, name: str, sleep=time.sleep) -> list[dict]:
    """Free photos geotagged close to the point (network)."""
    found = _commons(
        {
            "action": "query",
            "list": "geosearch",
            "gscoord": f"{lat:.6f}|{lon:.6f}",
            "gsradius": COMMONS_RADIUS_NAMED_M if is_named_place(name) else COMMONS_RADIUS_M,
            "gsnamespace": 6,
            "gslimit": 30,
        },
        sleep=sleep,
    )
    hits = found.get("query", {}).get("geosearch", [])
    if not hits:
        return []
    dist = {h["title"]: h.get("dist", 0) for h in hits}
    info = _commons(
        {
            "action": "query",
            "titles": "|".join(list(dist)[:30]),
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": FULL_WIDTH,
            "iiextmetadatafilter": "Artist|LicenseShortName",
        },
        sleep=sleep,
    )
    candidates = []
    for page in info.get("query", {}).get("pages", []):
        ii = (page.get("imageinfo") or [None])[0]
        if not ii:
            continue
        meta = ii.get("extmetadata") or {}
        candidates.append(
            {
                "title": page.get("title", ""),
                "dist": dist.get(page.get("title", ""), 0),
                "mime": ii.get("mime"),
                "width": ii.get("width"),
                "height": ii.get("height"),
                "url": ii.get("thumburl") or ii.get("url"),
                "thumb": commons_thumb(ii.get("thumburl") or ii.get("url") or ""),
                "artist": _strip_html((meta.get("Artist") or {}).get("value", ""))[:120],
                "license": _strip_html((meta.get("LicenseShortName") or {}).get("value", ""))[:40],
                "page": ii.get("descriptionurl") or "",
            }
        )
    return pick_commons(candidates, name)


def match_place(places: list[dict], lat: float, lon: float, name: str) -> str | None:
    """The Google place that *is* this point: close by, sharing a place word, with photos."""
    wanted = place_words(name)
    if not wanted:
        return None
    best = None
    for p in places:
        loc = p.get("location") or {}
        if "latitude" not in loc or not p.get("photos"):
            continue
        d = distance_m(lat, lon, loc["latitude"], loc["longitude"])
        shared = wanted & words((p.get("displayName") or {}).get("text", ""))
        if d <= PLACE_MAX_M and shared and (best is None or (len(shared), -d) > best[0]):
            best = ((len(shared), -d), p.get("id"))
    return best[1] if best else None


def google_place_id(lat: float, lon: float, name: str, key: str, sleep=time.sleep) -> str | None:
    """Google place id for a named point, or None (network; needs a Places key)."""
    if not key or not is_named_place(name):
        return None
    query = re.sub(r"\(.*?\)", " ", name)
    body = json.dumps(
        {
            "textQuery": query.strip(),
            "languageCode": "es",
            "maxResultCount": 5,
            "locationBias": {"circle": {"center": {"latitude": lat, "longitude": lon}, "radius": 1000.0}},
        }
    ).encode()
    req = urllib.request.Request(
        PLACES_TEXT,
        data=body,
        headers={
            "Content-Type": "application/json",
            "X-Goog-Api-Key": key,
            "X-Goog-FieldMask": "places.id,places.displayName,places.location,places.photos.name",
        },
    )
    data = _fetch_json(req, attempts=3, sleep=sleep)
    return match_place(data.get("places", []), lat, lon, name)
