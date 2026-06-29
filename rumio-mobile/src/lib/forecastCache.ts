import { File, Paths } from "expo-file-system";

import type { TripForecast } from "./weather";

/**
 * A small on-disk cache for trip forecasts, mirroring the web app's
 * localStorage cache. Serving a fresh cache instantly avoids a network round
 * trip, and a previously-planned trip then works fully offline at the
 * trailhead. Everything here is best-effort — a failed read/write must never
 * crash the planner, it just falls back to the network.
 */

/** A cached forecast is "fresh" for an hour (matches the web app). */
export const FRESH_MS = 60 * 60 * 1000;

function cacheFile(lat: number, lng: number, date: string): File {
  // Round coords so nearby trailheads share a forecast. Live in the cache dir
  // (not document) so the OS may reclaim it — forecasts are cheap to refetch.
  const name = `rumio-forecast-${lat.toFixed(3)}_${lng.toFixed(3)}_${date}.json`;
  return new File(Paths.cache, name);
}

/** Read a cached forecast for this location+date, or null if absent/unreadable. */
export async function readForecast(
  lat: number,
  lng: number,
  date: string
): Promise<TripForecast | null> {
  try {
    const f = cacheFile(lat, lng, date);
    if (!f.exists) return null;
    const txt = await f.text();
    return txt ? (JSON.parse(txt) as TripForecast) : null;
  } catch {
    return null;
  }
}

/** Persist a forecast for offline reuse. Best-effort — never throws. */
export function writeForecast(
  lat: number,
  lng: number,
  date: string,
  value: TripForecast
): void {
  try {
    const f = cacheFile(lat, lng, date);
    f.create({ overwrite: true });
    f.write(JSON.stringify(value));
  } catch {
    /* storage full / disabled — non-fatal */
  }
}
