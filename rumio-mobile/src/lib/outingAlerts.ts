import { savedDays } from "./dayForecasts";
import { type Outing, startOf, updateOuting } from "./outings";
import { leaveRough } from "./places";
import { weatherLine } from "./pickForDay";
import { cancelPlanAlerts, schedulePlanAlerts } from "./planAlerts";
import { roughPlan } from "./planRoute";
import { driveFor, lastKnownPos } from "./useDriveTimes";

/** The last forecast known for the day, for the evening reminder. */
export function outingWeather(o: Outing): string | undefined {
  const c = o.route.start_point?.coordinates;
  const day = c ? savedDays({ latitude: c[1], longitude: c[0] })?.find((d) => d.date === o.date) : undefined;
  return day ? weatherLine(day).text : undefined;
}

/**
 * Set (or remove) an outing's reminders as soon as it's planned, with what the
 * route's card knows. Its own page sets them again once it has the real stops
 * and the time to leave, but they no longer depend on you opening it.
 */
export async function remindAtOnce(o: Outing): Promise<void> {
  if (!o.remind) return cancelPlanAlerts(o.route.id);
  const c = o.route.start_point?.coordinates;
  if (!c) return;
  const pos = await lastKnownPos();
  const min = pos ? driveFor(pos, o.route)?.min : undefined;
  const start = startOf(o);
  const plan = roughPlan(o.route, start, o.outAndBack);
  if (plan.end.getTime() < Date.now()) return;
  const ok = await schedulePlanAlerts({
    routeId: o.route.id,
    routeName: o.route.title,
    outingId: o.id,
    weather: outingWeather(o),
    plan,
    end: { lat: c[1], lng: c[0] },
    leave: min != null ? leaveRough(start, min) : undefined,
  }).catch(() => undefined);
  if (ok) updateOuting(o.id, { remindedFor: "card" });
}
