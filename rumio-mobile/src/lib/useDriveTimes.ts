import { useEffect, useReducer } from "react";

import { driveMatrix, PLACES_ENABLED } from "./places";
import { START_HOUR } from "./tripTiming";

/**
 * Driving minutes from where you are to the start of each route in the list:
 * leaving now, and leaving tomorrow morning (Google's predicted traffic for
 * that hour). Asked in batches of 30, kept in memory per position (~1 km) so
 * scrolling back and forth doesn't ask again.
 */

export interface Drive {
  now?: number;
  tomorrow?: number;
}

type Pos = { latitude: number; longitude: number };
type Target = { id: number; start_point: { coordinates: [number, number] } | null };

const NOW_TTL_MS = 30 * 60 * 1000;
const cache = new Map<string, { drive: Drive; at: number }>();
const asking = new Set<string>();
let version = 0;
const listeners = new Set<() => void>();
const bump = () => {
  version++;
  listeners.forEach((l) => l());
};

const posKey = (p: Pos) => `${p.latitude.toFixed(2)},${p.longitude.toFixed(2)}`;
const keyOf = (p: Pos, id: number) => `${posKey(p)}:${id}`;

export function cachedDrive(pos: Pos | null, id: number): Drive | undefined {
  if (!pos) return undefined;
  const hit = cache.get(keyOf(pos, id));
  return hit && Date.now() - hit.at < NOW_TTL_MS ? hit.drive : undefined;
}

/** Tomorrow at an hour you'd leave for a day out, to ask for predicted traffic. */
export function tomorrowDeparture(now = new Date()): Date {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(START_HOUR - 1, 0, 0, 0);
  return d;
}

async function fetchBatch(pos: Pos, batch: { id: number; lat: number; lng: number }[]) {
  const origin = { lat: pos.latitude, lng: pos.longitude };
  const [now, tomorrow] = await Promise.all([
    driveMatrix(origin, batch).catch(() => ({}) as Record<string, { min: number }>),
    driveMatrix(origin, batch, tomorrowDeparture()).catch(() => ({}) as Record<string, { min: number }>),
  ]);
  const at = Date.now();
  for (const r of batch) {
    const drive: Drive = { now: now[String(r.id)]?.min, tomorrow: tomorrow[String(r.id)]?.min };
    // Nothing back (no road, quota, offline): leave it out so the estimate shows.
    if (drive.now != null || drive.tomorrow != null) cache.set(keyOf(pos, r.id), { drive, at });
  }
}

/** Re-renders when new drive times arrive; read them with ``cachedDrive``. */
export function useDriveTimes(pos: Pos | null, routes: Target[]): number {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    listeners.add(force);
    return () => {
      listeners.delete(force);
    };
  }, []);

  useEffect(() => {
    if (!PLACES_ENABLED || !pos) return;
    const missing = routes
      .filter((r) => r.start_point && !cachedDrive(pos, r.id) && !asking.has(keyOf(pos, r.id)))
      .map((r) => ({ id: r.id, lat: r.start_point!.coordinates[1], lng: r.start_point!.coordinates[0] }));
    if (!missing.length) return;
    missing.forEach((r) => asking.add(keyOf(pos, r.id)));
    (async () => {
      for (let i = 0; i < missing.length; i += 30) {
        const batch = missing.slice(i, i + 30);
        await fetchBatch(pos, batch).catch(() => {});
        batch.forEach((r) => asking.delete(keyOf(pos, r.id)));
        bump();
      }
    })();
  }, [pos, routes]);

  return version;
}
