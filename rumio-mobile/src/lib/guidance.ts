import { bearingDeg } from "./activityStats";
import { haversine, type LatLng, type NearestResult } from "./gpx";

/**
 * Where the "keep going / turn" arrow should point while following a route.
 * On the route it looks `aheadM` metres down the track; off the route it points
 * back at the closest point of the track.
 */
export function guidanceTarget(
  path: LatLng[],
  nearest: NearestResult,
  off: boolean,
  aheadM = 30,
): LatLng {
  if (off || path.length < 2) return nearest.point;
  let walked = 0;
  let prev = nearest.point;
  for (let i = nearest.index + 1; i < path.length; i++) {
    const d = haversine(prev, path[i]);
    if (walked + d >= aheadM) {
      const t = d > 0 ? (aheadM - walked) / d : 0;
      return {
        latitude: prev.latitude + (path[i].latitude - prev.latitude) * t,
        longitude: prev.longitude + (path[i].longitude - prev.longitude) * t,
      };
    }
    walked += d;
    prev = path[i];
  }
  return path[path.length - 1];
}

/** Signed angle in (−180, 180] from the direction you face to the target. */
export function relativeBearing(targetBearing: number, heading: number): number {
  let d = (targetBearing - heading + 540) % 360;
  d -= 180;
  return d === -180 ? 180 : d;
}

export type Hint = "straight" | "right" | "left" | "back";

/** A plain-language hint for a relative bearing. */
export function hintFor(relative: number): Hint {
  const a = Math.abs(relative);
  if (a <= 25) return "straight";
  if (a >= 140) return "back";
  return relative > 0 ? "right" : "left";
}

/** Bearing from `here` to the guidance target. */
export function bearingToTarget(here: LatLng, target: LatLng): number {
  return bearingDeg(here, target);
}

/**
 * Whole kilometres of the remaining distance that were crossed going from
 * `prevRemainingM` to `remainingM`; used to announce "1 km left" once each.
 */
export function crossedRemainingKm(prevRemainingM: number | null, remainingM: number): number | null {
  if (prevRemainingM == null) return null;
  const prevKm = Math.floor(prevRemainingM / 1000);
  const km = Math.floor(remainingM / 1000);
  // Only announce when we cross down through a whole-km boundary above zero.
  return km < prevKm && prevKm >= 1 ? prevKm : null;
}
