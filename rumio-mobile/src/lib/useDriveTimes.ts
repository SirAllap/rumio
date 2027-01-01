import * as Location from "expo-location";
import { useEffect, useReducer } from "react";

import { routeMinutes } from "./format";
import { driveMatrix, PLACES_ENABLED } from "./places";
import { estimateDriveMin, START_HOUR, tripWorth, type Worth } from "./tripTiming";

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

const toRad = (d: number) => (d * Math.PI) / 180;
function straightKm(a: Pos, lat: number, lng: number): number {
  const dLat = toRad(lat - a.latitude);
  const dLng = toRad(lng - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Driving minutes to a route's start: Google's when asked already, else a rough estimate. */
export function driveFor(pos: Pos, r: Target): { min: number; tomorrow?: number; estimated: boolean } | null {
  const c = r.start_point?.coordinates;
  if (!c) return null;
  const d = cachedDrive(pos, r.id);
  if (d?.now != null) return { min: d.now, tomorrow: d.tomorrow, estimated: false };
  return { min: estimateDriveMin(straightKm(pos, c[1], c[0])), tomorrow: d?.tomorrow, estimated: true };
}

type WorthTarget = Target & { duration_min: number; distance_km: number; elevation_gain_m: number; featured_rank?: number | null };

/** Whether recommending ``r`` from ``pos`` makes sense (see tripWorth). Unknown position: yes. */
export function worthFrom(pos: Pos | null, r: WorthTarget, maxDriveMin: number): Worth {
  if (!pos) return "ok";
  const d = driveFor(pos, r);
  if (!d) return "ok";
  return tripWorth({ driveMin: d.min, walkMin: routeMinutes(r), featured: r.featured_rank != null, maxDriveMin });
}

/** Straight-line radius (km) to ask the server for, for a drive of ``maxDriveMin``: generous, Google trims it. */
export const reachKm = (maxDriveMin: number) => Math.round(maxDriveMin);

/** Rough driving minutes as the crow flies, for when Google can't be asked. */
export const roughDriveMin = (pos: Pos, lat: number, lng: number) => estimateDriveMin(straightKm(pos, lat, lng));

const FRESH_MS = 5 * 60_000;

/** Where you are now: a fix of the last few minutes, or a new one. Never an old one. */
export async function currentPos(): Promise<Pos | null> {
  const p =
    (await Location.getLastKnownPositionAsync({ maxAge: FRESH_MS }).catch(() => null)) ??
    // Indoors it may never come: better none than waiting for ever.
    (await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null),
      new Promise<null>((done) => setTimeout(() => done(null), 15_000)),
    ]));
  return p ? { latitude: p.coords.latitude, longitude: p.coords.longitude } : null;
}

/**
 * Position for the lists, if location is already allowed (no prompt): a recent
 * one, a new rough one, and only if neither comes the last one known. Without
 * the age check, the drives were counted from wherever you were hours ago.
 */
export async function lastKnownPos(): Promise<Pos | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== "granted") return null;
    const p =
      (await Location.getLastKnownPositionAsync({ maxAge: FRESH_MS }).catch(() => null)) ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }).catch(() => null),
        new Promise<null>((done) => setTimeout(() => done(null), 6000)),
      ])) ??
      (await Location.getLastKnownPositionAsync());
    return p ? { latitude: p.coords.latitude, longitude: p.coords.longitude } : null;
  } catch {
    return null;
  }
}
