import { File, Paths } from "expo-file-system";

import type { RouteDetail, RouteListItem, Waypoint } from "./types";

/**
 * Offline route storage (premium). Saves a route's full detail + waypoints to
 * the document directory so its path, elevation and waypoints stay viewable with
 * no signal. (Basemap tiles still need connectivity — a documented follow-on;
 * this caches the route DATA, which is the part the app owns.)
 */

export interface OfflineRoutePayload {
  route: RouteDetail;
  waypoints: Waypoint[];
  savedAt: number;
}

const INDEX = "offline-routes-index.json";

const routeFile = (id: number | string) =>
  new File(Paths.document, `offline-route-${id}.json`);
const indexFile = () => new File(Paths.document, INDEX);

async function readIndex(): Promise<RouteListItem[]> {
  try {
    const f = indexFile();
    if (!f.exists) return [];
    const txt = await f.text();
    const list = txt ? (JSON.parse(txt) as RouteListItem[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeIndex(list: RouteListItem[]) {
  const f = indexFile();
  f.create({ overwrite: true });
  f.write(JSON.stringify(list));
}

/** Cache a route (and its waypoints) for offline viewing. Best-effort. */
export async function saveRouteOffline(
  route: RouteDetail,
  waypoints: Waypoint[],
): Promise<void> {
  try {
    const payload: OfflineRoutePayload = { route, waypoints, savedAt: Date.now() };
    const f = routeFile(route.id);
    f.create({ overwrite: true });
    f.write(JSON.stringify(payload));
    // RouteDetail extends RouteListItem, so the route itself feeds the cards.
    const card: RouteListItem = route;
    const next = [card, ...(await readIndex()).filter((r) => r.id !== route.id)];
    writeIndex(next);
  } catch {
    /* best-effort cache; a failed write just means it isn't available offline */
  }
}

/** Remove a cached route. */
export async function removeRouteOffline(id: number | string): Promise<void> {
  try {
    const f = routeFile(id);
    if (f.exists) f.delete();
    const next = (await readIndex()).filter((r) => String(r.id) !== String(id));
    writeIndex(next);
  } catch {
    /* ignore */
  }
}

/** The cached route detail + waypoints, or null if not downloaded/unreadable. */
export async function getOfflineRoute(
  id: number | string,
): Promise<OfflineRoutePayload | null> {
  try {
    const f = routeFile(id);
    if (!f.exists) return null;
    const txt = await f.text();
    return txt ? (JSON.parse(txt) as OfflineRoutePayload) : null;
  } catch {
    return null;
  }
}

export function isRouteOffline(id: number | string): boolean {
  return routeFile(id).exists;
}

/** Summaries of all downloaded routes, newest first (for the Offline list). */
export function listOfflineRoutes(): Promise<RouteListItem[]> {
  return readIndex();
}
