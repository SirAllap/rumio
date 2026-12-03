import { haversine, type TrackPoint } from "./gpx";

/**
 * Statistics for a recorded track, computed on the phone so the summary screen
 * works before (and without) any upload. Mirrors the server's route-type
 * classification so what the user sees here matches what the route page shows.
 */

export type RouteKind = "loop" | "out_and_back" | "point_to_point" | "";

export interface Split {
  /** 1-based kilometre number. */
  km: number;
  /** Seconds spent on this kilometre. */
  seconds: number;
}

export interface ActivityStats {
  distanceM: number;
  /** Wall-clock duration between the first and last fix, in seconds. */
  durationS: number;
  /** Time actually moving (stops and pauses excluded), in seconds. */
  movingS: number;
  /** Average speed while moving, km/h. */
  avgSpeedKmh: number;
  ascentM: number;
  descentM: number;
  minAltM: number | null;
  maxAltM: number | null;
  splits: Split[];
  kind: RouteKind;
  /** Index into `points` of the farthest point from the start (the turnaround). */
  turnIndex: number;
  /** Distance from the start to the turnaround point, in metres. */
  turnDistanceM: number;
  /** Altitude samples as [distance_km, altitude_m] for the elevation chart. */
  profile: [number, number][];
}

// A gap between two fixes longer than this is a pause/signal loss, not movement.
const MAX_MOVING_GAP_S = 60;
// Slower than this between fixes counts as standing still.
const MIN_MOVING_SPEED_MS = 0.3;
// Altitude changes smaller than this are GPS noise, not climbing.
const ALT_HYSTERESIS_M = 3;

// A point "retraces" the track when another part of the track (not its own
// neighbourhood) passes within this distance: GPS noise on the same path is
// ~5-20 m, while a return along the other bank of a river or a parallel
// track is 40 m+ away and makes a real loop.
const RETRACE_M = 30;
// Parts of the track this close along it are the same stretch, not a return.
const SAME_STRETCH_M = 250;

/** Port of the server's `classify_route_type` (core/geo.py). */
export function classifyKind(points: { latitude: number; longitude: number }[]): RouteKind {
  if (points.length < 3) return "";
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + haversine(points[i - 1], points[i]));
  const total = cum[cum.length - 1];
  if (total <= 0) return "";
  const endGap = haversine(points[0], points[points.length - 1]);
  if (endGap > 0.25 * total && endGap > 500) return "point_to_point";

  // Local flat projection (metres) — fine at trail scale.
  const lat0 = (points[0].latitude * Math.PI) / 180;
  const xy = points.map((p) => [
    p.longitude * 111320 * Math.cos(lat0),
    p.latitude * 110540,
  ]);
  // [distance to segment k, along-track position of its nearest point]
  const nearestOn = (px: number, py: number, k: number): [number, number] => {
    const [ax, ay] = xy[k];
    const [bx, by] = xy[k + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    return [Math.hypot(px - (ax + t * dx), py - (ay + t * dy)), cum[k] + t * (cum[k + 1] - cum[k])];
  };

  // Sample up to ~120 points; compare each with every segment of the full
  // track (not just other samples, whose spacing would blur the test).
  const stride = Math.max(1, Math.floor(points.length / 120));
  let n = 0;
  let twins = 0;
  for (let i = 0; i < points.length; i += stride) {
    n++;
    const [px, py] = xy[i];
    for (let k = 0; k < points.length - 1; k++) {
      const [dist, along] = nearestOn(px, py, k);
      // The nearby ground must be a *different* stretch of the track.
      if (dist < RETRACE_M && Math.abs(along - cum[i]) >= SAME_STRETCH_M) {
        twins++;
        break;
      }
    }
  }
  return twins / n > 0.5 ? "out_and_back" : "loop";
}

/** Sum of ups and downs with hysteresis, so GPS jitter doesn't inflate either. */
export function ascentDescent(alts: number[]): { ascent: number; descent: number } {
  let ascent = 0;
  let descent = 0;
  if (alts.length === 0) return { ascent, descent };
  let ref = alts[0];
  for (const a of alts) {
    if (a - ref >= ALT_HYSTERESIS_M) {
      ascent += a - ref;
      ref = a;
    } else if (ref - a >= ALT_HYSTERESIS_M) {
      descent += ref - a;
      ref = a;
    }
  }
  return { ascent, descent };
}

export function computeActivityStats(points: TrackPoint[]): ActivityStats {
  const empty: ActivityStats = {
    distanceM: 0,
    durationS: 0,
    movingS: 0,
    avgSpeedKmh: 0,
    ascentM: 0,
    descentM: 0,
    minAltM: null,
    maxAltM: null,
    splits: [],
    kind: "",
    turnIndex: 0,
    turnDistanceM: 0,
    profile: [],
  };
  if (points.length < 2) return empty;

  let distanceM = 0;
  let movingS = 0;
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const d = haversine(points[i - 1], points[i]);
    distanceM += d;
    cum.push(distanceM);
    const t0 = points[i - 1].timestamp;
    const t1 = points[i].timestamp;
    if (t0 != null && t1 != null) {
      const dt = (t1 - t0) / 1000;
      if (dt > 0 && dt <= MAX_MOVING_GAP_S && d / dt >= MIN_MOVING_SPEED_MS) movingS += dt;
    }
  }

  const first = points[0].timestamp;
  const last = points[points.length - 1].timestamp;
  const durationS = first != null && last != null ? Math.max(0, (last - first) / 1000) : 0;

  // Splits: the time at which the cumulative distance crosses each whole km,
  // interpolated between the two surrounding fixes.
  const splits: Split[] = [];
  if (first != null) {
    let nextKm = 1;
    let prevT = first;
    for (let i = 1; i < points.length && nextKm * 1000 <= distanceM; i++) {
      const tA = points[i - 1].timestamp;
      const tB = points[i].timestamp;
      while (nextKm * 1000 <= cum[i] && tA != null && tB != null) {
        const span = cum[i] - cum[i - 1] || 1;
        const frac = (nextKm * 1000 - cum[i - 1]) / span;
        const t = tA + frac * (tB - tA);
        splits.push({ km: nextKm, seconds: Math.max(0, (t - prevT) / 1000) });
        prevT = t;
        nextKm++;
      }
    }
  }

  const alts: number[] = [];
  const profile: [number, number][] = [];
  points.forEach((p, i) => {
    if (p.altitude != null && Number.isFinite(p.altitude)) {
      alts.push(p.altitude);
      profile.push([cum[i] / 1000, p.altitude]);
    }
  });
  const { ascent, descent } = ascentDescent(alts);

  let turnIndex = 0;
  let turnDistanceM = 0;
  let farthest = 0;
  for (let i = 0; i < points.length; i++) {
    const d = haversine(points[0], points[i]);
    if (d > farthest) {
      farthest = d;
      turnIndex = i;
    }
  }
  turnDistanceM = cum[turnIndex];

  return {
    distanceM,
    durationS,
    movingS,
    avgSpeedKmh: movingS > 0 ? distanceM / 1000 / (movingS / 3600) : 0,
    ascentM: ascent,
    descentM: descent,
    minAltM: alts.length ? Math.min(...alts) : null,
    maxAltM: alts.length ? Math.max(...alts) : null,
    splits,
    kind: classifyKind(points),
    turnIndex,
    turnDistanceM,
    profile,
  };
}

export const KIND_LABELS: Record<Exclude<RouteKind, "">, string> = {
  loop: "Circular",
  out_and_back: "Ida y vuelta",
  point_to_point: "Lineal (inicio y final distintos)",
};

/** Compass bearing in degrees (0 = north, clockwise) from `a` to `b`. */
export function bearingDeg(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(b.longitude - a.longitude)) * Math.cos(toRad(b.latitude));
  const x =
    Math.cos(toRad(a.latitude)) * Math.sin(toRad(b.latitude)) -
    Math.sin(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.cos(toRad(b.longitude - a.longitude));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export interface RouteMarkers {
  kind: RouteKind;
  /** Index of the turnaround (farthest point from the start). */
  turnIndex: number;
  /** Distance along the track to the turnaround, in km. */
  turnKm: number;
  /** True when start and finish are far enough apart to need two pins. */
  separateFinish: boolean;
  /** Direction arrows along the outbound leg. */
  arrows: { latitude: number; longitude: number; bearing: number }[];
}

/**
 * What the route map needs to draw: the turnaround, whether start and finish
 * coincide, and a handful of direction arrows. `kind` can be passed in when the
 * server already classified the route.
 */
export function routeMarkers(
  coords: { latitude: number; longitude: number }[],
  knownKind?: string,
  arrowCount = 5,
): RouteMarkers {
  const none: RouteMarkers = { kind: "", turnIndex: 0, turnKm: 0, separateFinish: false, arrows: [] };
  if (coords.length < 2) return none;

  const cum: number[] = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));

  let turnIndex = 0;
  let farthest = 0;
  for (let i = 0; i < coords.length; i++) {
    const d = haversine(coords[0], coords[i]);
    if (d > farthest) {
      farthest = d;
      turnIndex = i;
    }
  }

  const kind: RouteKind =
    knownKind === "loop" || knownKind === "out_and_back" || knownKind === "point_to_point"
      ? knownKind
      : classifyKind(coords);

  // Arrows go along the outbound leg only (a return that retraces it would just
  // overlap them); for loops and one-way routes they cover the whole track.
  const lastIdx = kind === "out_and_back" ? turnIndex : coords.length - 1;
  const arrows: RouteMarkers["arrows"] = [];
  if (lastIdx >= 2) {
    for (let k = 1; k <= arrowCount; k++) {
      const i = Math.min(lastIdx - 1, Math.max(0, Math.round((k / (arrowCount + 1)) * lastIdx)));
      arrows.push({
        latitude: coords[i].latitude,
        longitude: coords[i].longitude,
        bearing: bearingDeg(coords[i], coords[i + 1]),
      });
    }
  }

  return {
    kind,
    turnIndex,
    turnKm: cum[turnIndex] / 1000,
    separateFinish: haversine(coords[0], coords[coords.length - 1]) > 100,
    arrows,
  };
}

/**
 * Keep only the part of a track between `startM` and `endM` metres along it
 * (e.g. to cut the walk to the car off either end). Returns the original array
 * when nothing would be removed, and never returns fewer than two points.
 */
export function trimPoints<T extends { latitude: number; longitude: number }>(
  points: T[],
  startM: number,
  endM: number,
): T[] {
  if (points.length < 2) return points;
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + haversine(points[i - 1], points[i]));
  const total = cum[cum.length - 1];
  if (startM <= 0 && endM >= total) return points;
  const kept = points.filter((_, i) => cum[i] >= startM && cum[i] <= endM);
  return kept.length >= 2 ? kept : points;
}
