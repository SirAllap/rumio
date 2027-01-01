import type { PlanRoute } from "@/components/DayPlanCard";

import { recordedMinutes } from "./format";
import { cumulativeDistances, type LatLng } from "./gpx";
import { climbTotals, isRoundTrip, movingMinutes } from "./navigation";
import { getPrefs } from "./prefs";
import type { RouteDetail } from "./types";

export const trackOf = (route: RouteDetail | null | undefined): LatLng[] =>
  route?.path?.coordinates?.map(([lng, lat]) => ({ latitude: lat, longitude: lng })) ?? [];

/** Everything the day plan needs: track, profile, walking time one way. */
export function toPlanRoute(route: RouteDetail | null | undefined, coords: LatLng[]): PlanRoute | undefined {
  if (!route || coords.length < 2) return undefined;
  const cum = cumulativeDistances(coords);
  const totalM = cum[cum.length - 1];
  const totalKm = route.distance_km || totalM / 1000;
  const profile: [number, number][] = route.elevation_profile?.length > 1 ? route.elevation_profile : [[0, 0], [totalKm, 0]];
  const { upM, downM } = climbTotals(profile);
  // A recorded time is the real one; otherwise the pace model, +10 % for short pauses
  // (the long stops are planned explicitly).
  const oneWayWalkMin =
    recordedMinutes(route) || Math.round(movingMinutes(totalKm, upM, downM, getPrefs().pace) * 1.1);
  const linear = !isRoundTrip(coords, totalM) && route.route_type !== "loop";
  return {
    id: route.id,
    name: route.title,
    track: coords,
    profile,
    oneWayWalkMin,
    linear,
    outAndBackDefault: linear && route.route_type === "out_and_back",
  };
}
