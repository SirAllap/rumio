export interface TrackPoint {
  latitude: number;
  longitude: number;
  altitude?: number | null;
  timestamp?: number | null; // ms since epoch
}

/** Build a GPX 1.1 XML document from recorded track points. */
export function buildGpx(points: TrackPoint[], name = "Rumio recording"): string {
  const trkpts = points
    .map((p) => {
      const ele =
        p.altitude != null ? `<ele>${p.altitude.toFixed(1)}</ele>` : "";
      const time =
        p.timestamp != null
          ? `<time>${new Date(p.timestamp).toISOString()}</time>`
          : "";
      return `      <trkpt lat="${p.latitude}" lon="${p.longitude}">${ele}${time}</trkpt>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Rumio" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${escapeXml(name)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Haversine distance in metres between two coordinates. */
export function haversine(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// --- Trail-following geometry (used by the Navigate screen) ---

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface NearestResult {
  /** Index of the segment's start point in the path. */
  index: number;
  /** The closest point on the path to the query point. */
  point: LatLng;
  /** Perpendicular distance (m) from the query point to the path. */
  distanceM: number;
  /** Position along the segment, 0..1. */
  segmentT: number;
}

/**
 * Closest point on segment a→b to p. Projection is done in a local planar frame
 * (longitude scaled by cos(lat)) which is accurate at trail scale; the returned
 * point is the linear interpolation a + t·(b−a), with t clamped to [0,1].
 */
export function nearestOnSegment(p: LatLng, a: LatLng, b: LatLng): { point: LatLng; distanceM: number; t: number } {
  const latRef = ((a.latitude + b.latitude) / 2) * (Math.PI / 180);
  const kx = Math.cos(latRef); // longitude metres-per-degree scale, relative to latitude
  // Work relative to `a` in the scaled frame.
  const bx = (b.longitude - a.longitude) * kx;
  const by = b.latitude - a.latitude;
  const px = (p.longitude - a.longitude) * kx;
  const py = p.latitude - a.latitude;
  const len2 = bx * bx + by * by;
  let t = len2 === 0 ? 0 : (px * bx + py * by) / len2;
  t = Math.max(0, Math.min(1, t));
  const point: LatLng = {
    latitude: a.latitude + t * (b.latitude - a.latitude),
    longitude: a.longitude + t * (b.longitude - a.longitude),
  };
  return { point, distanceM: haversine(p, point), t };
}

/** Closest point on a whole path to p — i.e. the off-route distance and where on the track you are. */
export function nearestOnPath(p: LatLng, path: LatLng[]): NearestResult {
  if (path.length === 0) {
    return { index: 0, point: p, distanceM: 0, segmentT: 0 };
  }
  if (path.length === 1) {
    return { index: 0, point: path[0], distanceM: haversine(p, path[0]), segmentT: 0 };
  }
  let best: NearestResult = {
    index: 0,
    point: path[0],
    distanceM: Infinity,
    segmentT: 0,
  };
  for (let i = 0; i < path.length - 1; i++) {
    const r = nearestOnSegment(p, path[i], path[i + 1]);
    if (r.distanceM < best.distanceM) {
      best = { index: i, point: r.point, distanceM: r.distanceM, segmentT: r.t };
    }
  }
  return best;
}

/** Prefix sums of segment lengths (m); `result[i]` = distance from the start to `path[i]`. */
export function cumulativeDistances(path: LatLng[]): number[] {
  const cum = [0];
  for (let i = 1; i < path.length; i++) {
    cum.push(cum[i - 1] + haversine(path[i - 1], path[i]));
  }
  return cum;
}

/** Distance along the track from the start to a projected nearest point. */
export function distanceAlong(
  path: LatLng[],
  nearest: NearestResult,
  cumulative: number[],
): number {
  if (path.length === 0) return 0;
  return cumulative[nearest.index] + haversine(path[nearest.index], nearest.point);
}

/** Distance remaining to the end of the track from a projected nearest point. */
export function distanceRemaining(
  path: LatLng[],
  nearest: NearestResult,
  cumulative: number[],
): number {
  const total = cumulative[cumulative.length - 1] ?? 0;
  return Math.max(0, total - distanceAlong(path, nearest, cumulative));
}

/** First item whose along-track distance is at or ahead of the user, or null. */
export function nextAhead<T extends { alongM: number }>(
  items: T[],
  distanceAlongM: number,
): T | null {
  let best: T | null = null;
  for (const it of items) {
    if (it.alongM >= distanceAlongM && (!best || it.alongM < best.alongM)) {
      best = it;
    }
  }
  return best;
}
