import { useSyncExternalStore } from "react";

import { getRoute, getWaypoints } from "./api";
import { isRouteOffline, removeRouteOffline, saveRouteOffline } from "./offline";
import { downloadRouteTiles, hasOfflineTiles, OFFLINE_MAPS_ENABLED, removeRouteTilesMarker } from "./offlineTiles";
import { trackOf } from "./planRoute";

/**
 * Getting a whole route on the phone (track, points and map). It lives outside
 * the screens: planning an outing starts it, and its page shows how it goes.
 */
export type Download = "yes" | "no" | number; // number: percent under way

const busy = new Map<number, number>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

const onPhone = (id: number) => isRouteOffline(id) && (!OFFLINE_MAPS_ENABLED || hasOfflineTiles(id));

/** Download it unless it's already here or on its way. Never throws. */
export async function downloadRoute(id: number): Promise<void> {
  if (busy.has(id) || onPhone(id)) return;
  busy.set(id, 0);
  tell();
  try {
    const route = await getRoute(id);
    const points = await getWaypoints(id).catch(() => []);
    await saveRouteOffline(route, points);
    await downloadRouteTiles(id, trackOf(route), (done, total) => {
      const pct = Math.floor((done / Math.max(1, total)) * 100);
      if (pct === busy.get(id)) return;
      busy.set(id, pct);
      tell();
    });
  } catch {
    // No signal: the button on the outing's page is still there.
  } finally {
    busy.delete(id);
    tell();
  }
}

/** Take it off the phone. */
export async function removeDownload(id: number): Promise<void> {
  await removeRouteOffline(id);
  removeRouteTilesMarker(id);
  tell();
}

export function useDownload(id: number): Download {
  const get = () => busy.get(id) ?? (onPhone(id) ? "yes" : "no");
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    get,
    get,
  );
}
