import type { PlanRoute } from "@/components/DayPlanCard";

import { buildDayPlan, type DayPlan } from "./dayPlan";
import { recordedMinutes, routeMinutes, STOPS } from "./format";
import { cumulativeDistances, type LatLng } from "./gpx";
import { climbTotals, isRoundTrip, movingMinutes } from "./navigation";
import { getPrefs } from "./prefs";
import type { RouteDetail, RouteListItem } from "./types";

/** Short pauses only: snacks and lunch are stops of their own in the plan. */
const PAUSES = 1.3;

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
  // A recorded time is the real one; otherwise the pace model with its short
  // pauses (the long stops are planned explicitly).
  const oneWayWalkMin =
    recordedMinutes(route) || Math.round(movingMinutes(totalKm, upM, downM, getPrefs().pace) * PAUSES);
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

/** The day with only what a route's card knows: same stops and finish as the full plan, give or take. */
export function roughPlan(r: RouteListItem, start: Date, outAndBack: boolean): DayPlan {
  const c = r.start_point?.coordinates;
  return buildDayPlan({
    start,
    profile: [[0, 0], [r.distance_km, 0]],
    oneWayWalkMin: recordedMinutes(r) || Math.round((routeMinutes(r) / STOPS) * PAUSES),
    outAndBack,
    pois: [],
    lat: c?.[1] ?? 37,
    lng: c?.[0] ?? -5.5,
    pace: getPrefs().pace,
  });
}
