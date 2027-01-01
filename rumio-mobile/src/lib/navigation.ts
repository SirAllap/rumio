import { STOPS } from "./format";
import { haversine, type LatLng, type NearestResult, nearestOnPath, nearestOnSegment } from "./gpx";

/** Which way the route is being followed: as drawn (fwd) or from the far end (rev). */
export type Dir = "fwd" | "rev";

/** Within this distance (m) of the track the session counts as started. */
export const START_RADIUS_M = 100;
/** Farther than this from the track (m) while following it means "off route". */
export const OFF_ROUTE_M = 50;
/** An end of the track this close (m) tells us which end the user began at. */
export const END_SNAP_M = 150;
/** Movement (m) along the track needed before the direction is re-evaluated. */
export const DIRECTION_MIN_MOVE_M = 60;

export function orient<T>(path: T[], dir: Dir): T[] {
  return dir === "rev" ? path.slice().reverse() : path;
}

/** Best guess of the direction from the first fix on the track, or null if unclear. */
export function directionFromPosition(alongM: number, totalM: number): Dir | null {
  if (alongM <= END_SNAP_M) return "fwd";
  if (totalM - alongM <= END_SNAP_M) return "rev";
  return null;
}

/** Direction implied by moving along the track (absolute positions), or null if too little movement. */
export function directionFromMotion(prevAlongM: number, alongM: number): Dir | null {
  const d = alongM - prevAlongM;
  if (Math.abs(d) < DIRECTION_MIN_MOVE_M) return null;
  return d > 0 ? "fwd" : "rev";
}

/** True when the track returns (almost) to where it started: loop or out-and-back. */
export function isRoundTrip(path: LatLng[], totalM: number): boolean {
  if (path.length < 2 || totalM < 500) return false;
  return haversine(path[0], path[path.length - 1]) <= 200;
}

/** The point of a round-trip farthest from the start, with its distance along the track. */
export function turnaround(
  path: LatLng[],
  cum: number[],
): { alongM: number; point: LatLng } | null {
  if (path.length < 3) return null;
  let best = 0;
  let bestD = -1;
  for (let i = 0; i < path.length; i++) {
    const d = haversine(path[0], path[i]);
    if (d > bestD) {
      bestD = d;
      best = i;
    }
  }
  return { alongM: cum[best], point: path[best] };
}

/** Seconds left at `speedMs`, or null when there is no usable speed. */
export function etaSeconds(remainingM: number, speedMs: number | null): number | null {
  if (speedMs == null || speedMs < 0.3) return null;
  return remainingM / speedMs;
}

/** Walking speed (m/s) assumed until enough real movement has been measured. */
export const DEFAULT_SPEED_MS = 1.2;

/**
 * Blend of the default pace and the measured moving speed: trusts the
 * measurement more as the distance covered grows (full trust after 1 km).
 */
export function blendedSpeed(movedM: number, movingSeconds: number): number {
  if (movingSeconds < 30 || movedM < 30) return DEFAULT_SPEED_MS;
  const measured = movedM / movingSeconds;
  const w = Math.min(1, movedM / 1000);
  return DEFAULT_SPEED_MS * (1 - w) + measured * w;
}

/** Sunset (UTC instant) for a place and day (NOAA approximation); null in polar day/night. */
export function sunsetUtc(lat: number, lng: number, date: Date): Date | null {
  return sunEventUtc(lat, lng, date, 1);
}

/** Sunrise (UTC instant) for a place and day; null in polar day/night. */
export function sunriseUtc(lat: number, lng: number, date: Date): Date | null {
  return sunEventUtc(lat, lng, date, -1);
}

function sunEventUtc(lat: number, lng: number, date: Date, sign: 1 | -1): Date | null {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const dayOfYear = Math.floor((date.getTime() - start) / 86400000);
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const eq =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  const rad = Math.PI / 180;
  const cosHa =
    Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) -
    Math.tan(lat * rad) * Math.tan(decl);
  if (cosHa > 1 || cosHa < -1) return null;
  const ha = Math.acos(cosHa) / rad;
  const minutes = 720 - 4 * (lng - sign * ha) - eq;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) + minutes * 60000);
}

/** Compass heading (deg) at which the phone points; ignores unusable values. */
export function usableHeading(h: number | null | undefined): number | null {
  return h != null && Number.isFinite(h) && h >= 0 ? h : null;
}

/**
 * Closest point of the track within a window of distance along it. Out-and-back
 * tracks overlap themselves, so a plain global search can jump to the wrong leg;
 * searching near the last known position — and, between legs that are about as
 * close, preferring the one ahead — keeps progress monotonic. Falls back to the
 * global search when the window match is poor (the user re-joined elsewhere).
 */
export function nearestInWindow(
  p: LatLng,
  path: LatLng[],
  cum: number[],
  centerM: number,
  backM = 150,
  aheadM = 500,
): NearestResult {
  const lo = centerM - backM;
  const hi = centerM + aheadM;
  let best: NearestResult | null = null;
  let bestScore = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    if (cum[i + 1] < lo || cum[i] > hi) continue;
    const r = nearestOnSegment(p, path[i], path[i + 1]);
    const along = cum[i] + (cum[i + 1] - cum[i]) * r.t;
    // Being behind costs a lot, being far ahead a little.
    const score =
      r.distanceM + (along < centerM ? (centerM - along) * 0.5 : (along - centerM) * 0.02);
    if (score < bestScore) {
      bestScore = score;
      best = { index: i, point: r.point, distanceM: r.distanceM, segmentT: r.t };
    }
  }
  if (best && best.distanceM <= OFF_ROUTE_M * 1.5) return best;
  return nearestOnPath(p, path);
}

export interface Climb {
  /** Distance from your position to the start of the climb (km). */
  inKm: number;
  /** Length of the climb (km). */
  lengthKm: number;
  /** Height gained (m). */
  gainM: number;
  /** Average grade (%). */
  gradePct: number;
}

/**
 * The next sustained climb ahead of `atKm` on an elevation profile
 * ([km, m] pairs). A climb ends when the trail drops `dropM` below its top;
 * climbs smaller than `minGainM` are ignored. Null when nothing is ahead.
 */
export function nextClimb(
  profile: [number, number][],
  atKm: number,
  minGainM = 30,
  dropM = 10,
): Climb | null {
  let i = profile.findIndex((p) => p[0] >= atKm);
  if (i < 0) return null;
  while (i < profile.length - 1) {
    // Walk down to a local low.
    while (i < profile.length - 1 && profile[i + 1][1] <= profile[i][1]) i++;
    const lo = i;
    let top = i;
    let j = i;
    while (j < profile.length - 1) {
      j++;
      if (profile[j][1] > profile[top][1]) top = j;
      else if (profile[top][1] - profile[j][1] >= dropM) break;
    }
    const gain = profile[top][1] - profile[lo][1];
    const length = profile[top][0] - profile[lo][0];
    if (gain >= minGainM && length > 0) {
      return {
        inKm: Math.max(0, profile[lo][0] - atKm),
        lengthKm: length,
        gainM: gain,
        gradePct: (gain / (length * 1000)) * 100,
      };
    }
    if (top <= i) i++;
    else i = top;
  }
  return null;
}

/** Reverse an elevation profile so it reads from the other end. */
export function reverseProfile(profile: [number, number][]): [number, number][] {
  const total = profile[profile.length - 1]?.[0] ?? 0;
  return profile
    .slice()
    .reverse()
    .map(([km, m]) => [total - km, m] as [number, number]);
}

/** Latest departure (local Date) to arrive `marginMin` before sunset; null when unknown. */
export function latestDeparture(
  sunset: Date | null,
  durationMin: number,
  marginMin = 15,
): Date | null {
  if (!sunset || !(durationMin > 0)) return null;
  return new Date(sunset.getTime() - (durationMin + marginMin) * 60000);
}

/**
 * Total time (min, breaks included) at a normal pace when only distance and
 * climb are known (descent assumed equal to the climb is too pessimistic for
 * one-way routes, so it's left out here).
 */
export function estimateMinutes(distanceKm: number, gainM: number): number {
  return routeTimes(distanceKm, gainM, 0).totalMin;
}

// ---- Time model -------------------------------------------------------------

export type Pace = "relaxed" | "normal" | "fast";

/** Flat speed (km/h) and how many metres of climb / descent cost one hour. */
const PACES: Record<Pace, { flatKmh: number; upMph: number; downMph: number }> = {
  relaxed: { flatKmh: 3.5, upMph: 400, downMph: 800 },
  normal: { flatKmh: 4.2, upMph: 500, downMph: 1000 },
  fast: { flatKmh: 5.0, upMph: 650, downMph: 1300 },
};

/** Share of moving time added for breaks (photos, snacks, rests). */
export const STOP_FACTOR = STOPS - 1;

/** Up and down metres along a profile from `fromKm` (3 m noise filter). */
export function climbTotals(
  profile: [number, number][],
  fromKm = 0,
): { upM: number; downM: number } {
  let up = 0;
  let down = 0;
  let ref: number | null = null;
  for (const [km, ele] of profile) {
    if (km < fromKm) continue;
    if (ref == null) {
      ref = ele;
      continue;
    }
    const d = ele - ref;
    if (d >= 3) {
      up += d;
      ref = ele;
    } else if (d <= -3) {
      down -= d;
      ref = ele;
    }
  }
  return { upM: Math.round(up), downM: Math.round(down) };
}

/** Walking time in motion (min) for a distance with climb and descent. */
export function movingMinutes(distanceKm: number, upM: number, downM: number, pace: Pace = "normal"): number {
  const p = PACES[pace];
  return (distanceKm / p.flatKmh + upM / p.upMph + downM / p.downMph) * 60;
}

/** Moving and total (with breaks) minutes for a route. */
export function routeTimes(
  distanceKm: number,
  upM: number,
  downM: number,
  pace: Pace = "normal",
): { movingMin: number; totalMin: number } {
  const moving = movingMinutes(distanceKm, upM, downM, pace);
  return { movingMin: Math.round(moving), totalMin: Math.round(moving * (1 + STOP_FACTOR)) };
}

/**
 * Minutes left, from the plan for what remains, scaled by how the walk is
 * actually going (elapsed time incl. stops vs. the plan for the part done).
 * Trusts the real pace once 1 km is covered; clamped to a sane range.
 */
export function remainingMinutes(
  planRemainingMovingMin: number,
  planDoneMovingMin: number,
  elapsedMin: number,
  doneKm: number,
): number {
  const planned = planRemainingMovingMin * (1 + STOP_FACTOR);
  if (doneKm < 1 || planDoneMovingMin <= 0 || elapsedMin <= 0) return planned;
  const ratio = Math.min(2.5, Math.max(0.5, elapsedMin / planDoneMovingMin));
  const w = Math.min(1, doneKm / 3); // full trust after 3 km
  return planRemainingMovingMin * ((1 + STOP_FACTOR) * (1 - w) + ratio * w);
}

/** Plan split at `atKm`: moving minutes done/remaining and climb left. */
export function splitPlan(
  profile: [number, number][],
  atKm: number,
  totalKm: number,
  pace: Pace = "normal",
): { doneMovingMin: number; remainingMovingMin: number; upLeftM: number; downLeftM: number } {
  const before = profile.filter(([km]) => km <= atKm);
  const done = climbTotals(before);
  const left = climbTotals(profile, atKm);
  return {
    doneMovingMin: movingMinutes(Math.max(0, atKm), done.upM, done.downM, pace),
    remainingMovingMin: movingMinutes(Math.max(0, totalKm - atKm), left.upM, left.downM, pace),
    upLeftM: left.upM,
    downLeftM: left.downM,
  };
}

/**
 * Which way to walk a one-way route, and why. Out and back: climb on the way
 * out (fresh legs) and descend on the way back. One way only: the direction
 * with less climbing. Null when the difference is too small to matter.
 */
export function recommendDirection(
  profile: [number, number][],
  roundTrip: boolean,
): { dir: Dir; reason: "climb_first" | "less_climb"; upFwd: number; upRev: number } | null {
  if (profile.length < 2) return null;
  const fwd = climbTotals(profile);
  const upFwd = fwd.upM;
  const upRev = fwd.downM; // walking it backwards, descents become climbs
  if (Math.abs(upFwd - upRev) < 40) return null;
  if (roundTrip) {
    return { dir: upFwd > upRev ? "fwd" : "rev", reason: "climb_first", upFwd, upRev };
  }
  return { dir: upFwd < upRev ? "fwd" : "rev", reason: "less_climb", upFwd, upRev };
}
