import { useEffect, useSyncExternalStore } from "react";

/**
 * App-wide "is there internet right now?". On a trail the signal comes and
 * goes, and with none every request used to hang until its timeout (up to
 * 75 s) before the saved copy was used. Now:
 * - a tiny probe (Google's generate_204) runs at launch and every 30 s;
 * - every API answer marks us online, every hard network failure offline;
 * - while offline, the API answers from the phone at once (see api.ts).
 */

const PROBE_URL = "https://clients3.google.com/generate_204";
const PROBE_TIMEOUT_MS = 4000;
const PROBE_EVERY_MS = 30_000;

let offline = false;
const listeners = new Set<() => void>();

export function isOffline(): boolean {
  return offline;
}

export function setOffline(next: boolean): void {
  if (next === offline) return;
  offline = next;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export async function probeNow(): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(PROBE_URL, { method: "GET", signal: ctrl.signal, cache: "no-store" });
    setOffline(res.status >= 500);
  } catch {
    setOffline(true);
  } finally {
    clearTimeout(timer);
  }
  return !offline;
}

let started = false;
/** Start the background probe once (called from the root layout). */
export function startConnectivityWatch(): void {
  if (started) return;
  started = true;
  void probeNow();
  setInterval(() => void probeNow(), PROBE_EVERY_MS);
}

/** True while there's no internet. Re-renders when that changes. */
export function useOffline(): boolean {
  return useSyncExternalStore(subscribe, isOffline, isOffline);
}

/**
 * Whether the online map can load. Used to show the downloaded topo map only
 * with no signal — drawn over Google's map when online it looked like two maps
 * glued together.
 */
export function useMapOnline(): boolean {
  useEffect(() => startConnectivityWatch(), []);
  return !useOffline();
}
