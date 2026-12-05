import { File, Paths } from "expo-file-system";

/**
 * The route being followed right now, saved every few seconds so closing the
 * app (or the OS killing it) never loses the walk: on the next start the user
 * is offered to continue where they were.
 */
export interface ActiveNav {
  routeId: number;
  title: string;
  savedAt: number;
  startedAt: number;
  pausedMs: number;
  movedM: number;
  movingS: number;
  deviations: number;
  dir: "fwd" | "rev";
  manualDir: boolean;
  leg: 1 | 2;
  roundTrip: boolean;
  /** Distance along the followed direction (m). */
  alongM: number;
  /** Moving minutes planned for the first leg when the user turned around. */
  leg1DoneMin: number;
  /** Own track as [lat, lng, altitude?, time?]. */
  track: (number | null)[][];
  /** Points of interest added on the way. */
  myPois?: MyPoi[];
  /** Where photos were taken. */
  photoSpots?: { latitude: number; longitude: number; t: number; km: number }[];
  /** Steps counted by the phone's sensor so far. */
  steps?: number;
}

export interface MyPoi {
  latitude: number;
  longitude: number;
  kind: string;
  name: string;
  note: string;
  t: number;
}

/** Sessions older than this are not offered any more. */
const MAX_AGE_MS = 14 * 60 * 60 * 1000;
const navFile = () => new File(Paths.document, "rumio-active-nav.json");
const bgFile = () => new File(Paths.document, "rumio-nav-bg-points.json");

export function hasActiveNavSync(): boolean {
  try {
    return navFile().exists;
  } catch {
    return false;
  }
}

export function saveActiveNav(s: ActiveNav): void {
  try {
    const f = navFile();
    if (!f.exists) f.create();
    f.write(JSON.stringify(s));
  } catch {
    // best effort
  }
}

export async function loadActiveNav(): Promise<ActiveNav | null> {
  try {
    const f = navFile();
    if (!f.exists) return null;
    const s = JSON.parse(await f.text()) as ActiveNav;
    if (!s || typeof s.routeId !== "number" || Date.now() - s.savedAt > MAX_AGE_MS) {
      clearActiveNav();
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export function clearActiveNav(): void {
  try {
    const f = navFile();
    if (f.exists) f.delete();
    const b = bgFile();
    if (b.exists) b.delete();
  } catch {
    // ignore
  }
}

/** Points received by the background service while the app was closed. */
export type BgPoint = { latitude: number; longitude: number; altitude?: number | null; timestamp?: number | null };

export function appendBgPoints(points: BgPoint[]): void {
  if (points.length === 0) return;
  try {
    const f = bgFile();
    let prev: BgPoint[] = [];
    if (f.exists) {
      try {
        prev = JSON.parse(f.textSync()) as BgPoint[];
      } catch {
        prev = [];
      }
    } else {
      f.create();
    }
    // Keep it bounded (~8 h at one fix every 5 s).
    f.write(JSON.stringify([...prev, ...points].slice(-6000)));
  } catch {
    // ignore
  }
}

export function drainBgPoints(): BgPoint[] {
  try {
    const f = bgFile();
    if (!f.exists) return [];
    const pts = JSON.parse(f.textSync()) as BgPoint[];
    f.delete();
    return Array.isArray(pts) ? pts : [];
  } catch {
    return [];
  }
}
