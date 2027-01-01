import { readCache, writeCache } from "./apiCache";
import { nextDays } from "./pickForDay";
import { type DayForecast, fetchWeekendForecasts } from "./weekend";

/**
 * The next days' forecast for a handful of trailheads, in one request. Kept
 * for two hours (weather doesn't move faster than that) and reused with no
 * signal for up to two days.
 */

type Point = { latitude: number; longitude: number };
type Entry = { at: number; days: DayForecast[] };

const FRESH = 2 * 3_600_000;
const USABLE = 48 * 3_600_000;
export const FORECAST_DAYS = 14;

// ~2 km: neighbouring trailheads share a forecast.
const keyOf = (p: Point) => `fc:${p.latitude.toFixed(2)},${p.longitude.toFixed(2)}`;

export function savedDays(p: Point): DayForecast[] | undefined {
  const e = readCache<Entry>(keyOf(p));
  return e && Date.now() - e.at < USABLE ? e.days : undefined;
}

/** Forecast per point (undefined where there's none). Never throws. */
export async function daysFor(points: Point[]): Promise<(DayForecast[] | undefined)[]> {
  const missing = new Map<string, Point>();
  for (const p of points) {
    const e = readCache<Entry>(keyOf(p));
    if (!e || Date.now() - e.at > FRESH) missing.set(keyOf(p), p);
  }
  if (missing.size) {
    const range = nextDays(new Date(), FORECAST_DAYS);
    try {
      const keys = [...missing.keys()];
      const got = await fetchWeekendForecasts([...missing.values()], [range[0], range[range.length - 1]]);
      got.forEach((days, i) => days.length && writeCache(keys[i], { at: Date.now(), days } satisfies Entry));
    } catch {
      // No signal: whatever was saved will do.
    }
  }
  return points.map(savedDays);
}
