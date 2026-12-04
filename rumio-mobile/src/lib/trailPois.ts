/**
 * What's along a trail, from OpenStreetMap (Overpass): water, viewpoints,
 * picnic spots and shelters to plan the stops; and for the dogs, the stretches
 * to watch (metal grates and walkways, dark tunnels, scrambles), dog bans and
 * leash rules, the protected area you're in and where a river runs beside the
 * path. One query per route, cached on the phone for a month.
 */

import { readCache, writeCache } from "./apiCache";
import { cumulativeDistances, haversine, nearestOnPath, type LatLng } from "./gpx";

export type PoiKind = "water" | "viewpoint" | "waterfall" | "picnic" | "shelter" | "peak";
export type StretchKind =
  | "metal"
  | "tunnel"
  | "scramble"
  | "dogNo"
  | "dogLeashed"
  | "river"
  | "cliff"
  | "road"
  | "rail"
  | "ford"
  | "suspension"
  | "ladder"
  | "paved"
  | "rocky";

/** Spots on the path a dog may not get past, or where to take care. */
export type HazardKind = "cattleGrid" | "stile" | "ford" | "ladder";

export interface TrailHazard {
  kind: HazardKind;
  lat: number;
  lng: number;
  alongM: number;
  offM: number;
}

/** What the map says about the land the route crosses (for the dogs). */
export interface TrailTerrain {
  pine?: boolean;
  wood?: boolean;
  grass?: boolean;
  pasture?: boolean;
  rocky?: boolean;
  stillWater?: boolean;
}

export interface TrailPoi {
  kind: PoiKind;
  name?: string;
  lat: number;
  lng: number;
  /** Metres from the start of the track to the closest point. */
  alongM: number;
  /** Metres off the track. */
  offM: number;
  /** Water: false when OSM says it's not drinkable (fine for the dogs, not for you). */
  potable?: boolean;
}

export interface TrailStretch {
  kind: StretchKind;
  name?: string;
  fromM: number;
  toM: number;
}

export interface TrailArea {
  name: string;
  /** "national_park" or a protected area; `dog` if OSM tags it (rare). */
  national: boolean;
  dog?: string;
}

export interface TrailInfo {
  pois: TrailPoi[];
  stretches: TrailStretch[];
  /** Point hazards (cattle grids, stiles, fords, ladders). */
  hazards: TrailHazard[];
  terrain: TrailTerrain;
  area?: TrailArea;
  fetchedAt: number;
}

const ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

/** Track thinned to about one point every `stepM` metres (max 250), for the query. */
export function thin(track: LatLng[], stepM = 120, max = 250): LatLng[] {
  if (track.length <= 2) return track;
  const out = [track[0]];
  let last = track[0];
  for (const p of track) {
    if (haversine(last, p) >= stepM) {
      out.push(p);
      last = p;
    }
  }
  const end = track[track.length - 1];
  if (out[out.length - 1] !== end) out.push(end);
  if (out.length <= max) return out;
  const k = Math.ceil(out.length / max);
  return out.filter((_, i) => i % k === 0 || i === out.length - 1);
}

/** How many points along the track we ask "what am I inside?". */
export const INSIDE_SAMPLES = 9;

/**
 * "is_in" at points spread along the track. A path that runs *inside* a big
 * wood never comes near the wood's outline, so the "around the track" search
 * alone misses it (Majaceite, El Pinsapar…).
 */
export function insideAt(pts: LatLng[]): string {
  const n = Math.min(INSIDE_SAMPLES, pts.length);
  const picks = n <= 1 ? pts.slice(0, 1) : Array.from({ length: n }, (_, i) => pts[Math.round((i * (pts.length - 1)) / (n - 1))]);
  return picks.map((p) => `is_in(${p.latitude.toFixed(5)},${p.longitude.toFixed(5)});`).join("");
}

export function overpassQuery(track: LatLng[]): string {
  const pts = thin(track);
  const poly = pts.map((p) => `${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`).join(",");
  const s = track[0];
  const near = (r: number) => `(around:${r},${poly})`;
  // The "around the track" search is the slow part: do it once per kind of
  // element and filter the sets by tag (much faster than one per tag).
  return `[out:json][timeout:60];
node${near(200)}->.n;
(
node.n[amenity~"^(drinking_water|water_point|watering_place)$"];
node.n[natural=spring];
node.n[man_made=water_tap];
node.n[tourism=viewpoint];
node.n[waterway=waterfall];
node.n[tourism=picnic_site];
node.n[leisure=picnic_table];
node.n[amenity=shelter];
node.n[tourism=wilderness_hut];
node.n[natural=peak][name];
node.n[barrier~"^(cattle_grid|stile)$"];
node.n[ford=yes];
node.n[highway=ladder];
);
out body;
way${near(40)}->.w;
(
way.w[highway][surface~"^(metal|metal_grid|grating)$"];
way.w[highway][tunnel=yes];
way.w[highway][sac_scale~"demanding|alpine"];
way.w[highway=via_ferrata];
way.w[highway][dog~"^(no|leashed)$"];
way.w[highway][access=no][!foot];
way.w[waterway~"^(river|stream)$"];
way.w[natural=cliff];
way.w[highway~"^(trunk|primary|secondary|trunk_link|primary_link|secondary_link)$"];
way.w[railway~"^(rail|narrow_gauge|light_rail)$"];
way.w[highway][ford=yes];
way.w[highway]["bridge:structure"=suspension];
way.w[highway=steps][ladder=yes];
way.w[highway=ladder];
way.w[highway~"^(path|footway|track|bridleway|cycleway|unclassified|service|residential|living_street|pedestrian)$"][surface~"^(asphalt|concrete|concrete:plates|paving_stones|sett|rock|stone)$"];
);
out tags geom;
rel${near(40)}->.r;
(
way.w[natural~"^(wood|grassland|scree|bare_rock)$"];
way.w[landuse~"^(forest|meadow|grass|farmyard|reservoir)$"];
way.w[natural=water][water~"^(pond|reservoir|lake|lagoon|basin)$"];
rel.r[natural~"^(wood|grassland|scree|bare_rock)$"];
rel.r[landuse~"^(forest|meadow|grass|reservoir)$"];
);
out tags;
is_in(${s.latitude.toFixed(5)},${s.longitude.toFixed(5)})->.a;
area.a[boundary~"^(protected_area|national_park)$"];
out tags;
(${insideAt(pts)})->.f;
area.f[~"^(natural|landuse)$"~"^(wood|forest|grassland|meadow)$"];
out tags;`;
}

interface OsmEl {
  type: "node" | "way" | "area" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: { lat: number; lon: number }[];
}

function poiKind(t: Record<string, string>): PoiKind | null {
  if (
    t.amenity === "drinking_water" ||
    t.amenity === "water_point" ||
    t.amenity === "watering_place" ||
    t.natural === "spring" ||
    t.man_made === "water_tap"
  )
    return "water";
  if (t.tourism === "viewpoint") return "viewpoint";
  if (t.waterway === "waterfall") return "waterfall";
  if (t.tourism === "picnic_site" || t.leisure === "picnic_table") return "picnic";
  if (t.amenity === "shelter" || t.tourism === "wilderness_hut") return "shelter";
  if (t.natural === "peak") return "peak";
  return null;
}

function potable(t: Record<string, string>): boolean | undefined {
  if (t.drinking_water === "no" || t.amenity === "watering_place") return false;
  if (t.drinking_water === "yes" || t.amenity === "drinking_water") return true;
  return undefined;
}

function hazardKind(t: Record<string, string>): HazardKind | null {
  if (t.barrier === "cattle_grid") return "cattleGrid";
  if (t.barrier === "stile") return "stile";
  if (t.ford === "yes") return "ford";
  if (t.highway === "ladder") return "ladder";
  return null;
}

const PAVED = /^(asphalt|concrete|concrete:plates|paving_stones|sett)$/;

function stretchKind(t: Record<string, string>): StretchKind | null {
  if (t.waterway === "river" || t.waterway === "stream") return "river";
  if (t.natural === "cliff") return "cliff";
  if (t.railway) return "rail";
  if (/^(trunk|primary|secondary)(_link)?$/.test(t.highway ?? "")) return "road";
  if (t.ford === "yes") return "ford";
  if (t["bridge:structure"] === "suspension") return "suspension";
  if (t.highway === "ladder" || (t.highway === "steps" && t.ladder === "yes")) return "ladder";
  if (t.dog === "no" || (t.access === "no" && !t.foot)) return "dogNo";
  if (t.dog === "leashed") return "dogLeashed";
  if (t.highway === "via_ferrata" || /demanding|alpine/.test(t.sac_scale ?? "")) return "scramble";
  if (/^(metal|metal_grid|grating)$/.test(t.surface ?? "")) return "metal";
  if (t.tunnel === "yes") return "tunnel";
  if (PAVED.test(t.surface ?? "")) return "paved";
  if (t.surface === "rock" || t.surface === "stone") return "rocky";
  return null;
}

/** Land the route crosses, from tags only (no geometry). */
function addTerrain(t: Record<string, string>, into: TrailTerrain): boolean {
  const wood = t.natural === "wood" || t.landuse === "forest";
  if (wood) {
    into.wood = true;
    if (t.leaf_type === "needleleaved" || t.wood === "coniferous" || /pin(ar|o|os|sapo|sapar)\b/i.test(t.name ?? "")) into.pine = true;
    return true;
  }
  if (t.natural === "grassland" || t.landuse === "meadow" || t.landuse === "grass") {
    into.grass = true;
    if (t.meadow === "pasture") into.pasture = true;
    return true;
  }
  if (t.landuse === "farmyard") {
    into.pasture = true;
    return true;
  }
  if (t.natural === "scree" || t.natural === "bare_rock") {
    into.rocky = true;
    return true;
  }
  if (t.natural === "water" || t.landuse === "reservoir") {
    into.stillWater = true;
    return true;
  }
  return false;
}

const RANGE_M: Record<StretchKind, number> = {
  river: 40,
  cliff: 30,
  road: 15,
  rail: 15,
  ford: 15,
  suspension: 15,
  ladder: 15,
  paved: 10,
  rocky: 10,
  dogNo: 25,
  dogLeashed: 25,
  scramble: 25,
  metal: 25,
  tunnel: 25,
};

/**
 * Stretches of the track that run along an OSM way: the track samples (every
 * ~20 m) within `rangeM` of the way, merged into from–to ranges.
 */
function along(track: LatLng[], cum: number[], way: LatLng[], rangeM: number): [number, number][] {
  if (way.length < 2) return [];
  const out: [number, number][] = [];
  let open: [number, number] | null = null;
  // Rough bbox prefilter: skip track points clearly away from the way.
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const p of way) {
    minLat = Math.min(minLat, p.latitude);
    maxLat = Math.max(maxLat, p.latitude);
    minLng = Math.min(minLng, p.longitude);
    maxLng = Math.max(maxLng, p.longitude);
  }
  const pad = rangeM / 90000; // degrees, generous
  for (let i = 0; i < track.length; i++) {
    const p = track[i];
    const inBox =
      p.latitude >= minLat - pad && p.latitude <= maxLat + pad && p.longitude >= minLng - pad * 1.3 && p.longitude <= maxLng + pad * 1.3;
    const hit = inBox && nearestOnPath(p, way).distanceM <= rangeM;
    if (hit) {
      if (open) open[1] = cum[i];
      else open = [cum[i], cum[i]];
    } else if (open) {
      out.push(open);
      open = null;
    }
  }
  if (open) out.push(open);
  return out;
}

/** Track resampled every ~20 m so short ways (a 15 m grate) aren't missed. */
function dense(track: LatLng[], stepM = 20): LatLng[] {
  const out: LatLng[] = [];
  for (let i = 0; i < track.length - 1; i++) {
    const a = track[i];
    const b = track[i + 1];
    const n = Math.max(1, Math.ceil(haversine(a, b) / stepM));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push({ latitude: a.latitude + (b.latitude - a.latitude) * t, longitude: a.longitude + (b.longitude - a.longitude) * t });
    }
  }
  if (track.length) out.push(track[track.length - 1]);
  return out;
}

/** Merge ranges of the same kind that touch (gaps under `gapM`) and drop specks. */
function merge(list: TrailStretch[], gapM = 150): TrailStretch[] {
  const byKind = new Map<StretchKind, TrailStretch[]>();
  for (const s of list) byKind.set(s.kind, [...(byKind.get(s.kind) ?? []), s]);
  const out: TrailStretch[] = [];
  for (const [kind, ss] of byKind) {
    ss.sort((a, b) => a.fromM - b.fromM);
    let cur: TrailStretch | null = null;
    for (const s of ss) {
      if (cur && s.fromM - cur.toM <= gapM) {
        cur.toM = Math.max(cur.toM, s.toM);
        cur.name = cur.name ?? s.name;
      } else {
        if (cur) out.push(cur);
        cur = { ...s };
      }
    }
    if (cur) out.push(cur);
    void kind;
  }
  // A river "beside the path" for 20 m is a crossing, not a stretch along it.
  // Paved or rocky for a few metres is a crossing or a patch, not the path.
  return out
    .filter((s) => s.kind !== "river" || s.toM - s.fromM >= 200)
    .filter((s) => (s.kind !== "paved" && s.kind !== "rocky") || s.toM - s.fromM >= 100)
    .sort((a, b) => a.fromM - b.fromM);
}

/** Turn an Overpass answer into what's along this track. Pure (tested). */
export function parseOverpass(json: { elements?: OsmEl[] }, track: LatLng[]): Omit<TrailInfo, "fetchedAt"> {
  const cum = cumulativeDistances(track);
  const pois: TrailPoi[] = [];
  const raw: TrailStretch[] = [];
  const hazards: TrailHazard[] = [];
  const terrain: TrailTerrain = {};
  let area: TrailArea | undefined;
  const fine = dense(track);
  const fineCum = cumulativeDistances(fine);
  for (const e of json.elements ?? []) {
    const t = e.tags ?? {};
    if (e.type === "node" && e.lat != null && e.lon != null) {
      const p = { latitude: e.lat, longitude: e.lon };
      const n = nearestOnPath(p, track);
      const a = track[n.index];
      const alongM = cum[n.index] + haversine(a, n.point);
      const hz = hazardKind(t);
      if (hz) {
        hazards.push({ kind: hz, lat: e.lat, lng: e.lon, alongM: Math.round(alongM), offM: Math.round(n.distanceM) });
        continue;
      }
      const kind = poiKind(t);
      if (!kind) continue;
      pois.push({
        kind,
        name: t.name,
        lat: e.lat,
        lng: e.lon,
        alongM: Math.round(alongM),
        offM: Math.round(n.distanceM),
        potable: kind === "water" ? potable(t) : undefined,
      });
    } else if ((e.type === "way" || e.type === "relation") && !e.geometry) {
      addTerrain(t, terrain);
    } else if (e.type === "way" && e.geometry) {
      const kind = stretchKind(t);
      if (!kind) continue;
      const way = e.geometry.map((g) => ({ latitude: g.lat, longitude: g.lon }));
      for (const [fromM, toM] of along(fine, fineCum, way, RANGE_M[kind])) {
        raw.push({ kind, name: t.name, fromM: Math.round(fromM), toM: Math.round(toM) });
      }
    } else if (e.type === "area" && !t.boundary) {
      addTerrain(t, terrain);
    } else if (e.type === "area" && t.name && !area) {
      area = { name: t.name, national: t.boundary === "national_park" || t.protect_class === "2", dog: t.dog };
    }
  }
  // The same fountain mapped twice, or a picnic table next to a picnic site: keep one.
  pois.sort((a, b) => a.alongM - b.alongM);
  const dedup = pois.filter(
    (p, i) => !pois.slice(0, i).some((q) => q.kind === p.kind && haversine({ latitude: q.lat, longitude: q.lng }, { latitude: p.lat, longitude: p.lng }) < 60),
  );
  // Cattle grids imply livestock; the same stile mapped twice counts once.
  hazards.sort((a, b) => a.alongM - b.alongM);
  const hz = hazards.filter((h, i) => !hazards.slice(0, i).some((q) => q.kind === h.kind && Math.abs(q.alongM - h.alongM) < 40));
  if (hz.some((h) => h.kind === "cattleGrid")) terrain.pasture = true;
  if (raw.some((r) => r.kind === "rocky" || r.kind === "scramble")) terrain.rocky = true;
  return { pois: dedup, stretches: merge(raw), hazards: hz, terrain, area };
}

const key = (routeId: string | number) => `osm:trail:v3:${routeId}`;
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function cachedTrailInfo(routeId: string | number): TrailInfo | undefined {
  return readCache<TrailInfo>(key(routeId));
}

const pending = new Map<string, Promise<TrailInfo>>();

/** What's along this route (cached for a month; one Overpass query). */
export function trailInfo(routeId: string | number, track: LatLng[]): Promise<TrailInfo> {
  const hit = cachedTrailInfo(routeId);
  if (hit && Date.now() - hit.fetchedAt < TTL_MS) return Promise.resolve(hit);
  const k = key(routeId);
  const running = pending.get(k);
  if (running) return running;
  const p = fetchTrailInfo(track)
    .then((info) => {
      writeCache(k, info);
      return info;
    })
    .finally(() => pending.delete(k));
  pending.set(k, p);
  return p;
}

async function fetchTrailInfo(track: LatLng[]): Promise<TrailInfo> {
  if (track.length < 2) return { pois: [], stretches: [], hazards: [], terrain: {}, fetchedAt: Date.now() };
  const body = `data=${encodeURIComponent(overpassQuery(track))}`;
  let lastErr: unknown;
  for (const url of ENDPOINTS) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 70000); // Overpass queues requests when busy
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`Overpass ${res.status}`);
      const json = (await res.json()) as { elements?: OsmEl[] };
      return { ...parseOverpass(json, track), fetchedAt: Date.now() };
    } catch (e) {
      lastErr = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}
