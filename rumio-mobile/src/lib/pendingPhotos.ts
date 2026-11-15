import { File, Paths } from "expo-file-system";

import { completeRoute, uploadRoutePhoto } from "./api";
import { photoFormData } from "./photos";

/**
 * Photos taken while following a route. They live on the phone (with the exact
 * point and kilometre) and are uploaded once the route is marked as done, so
 * they work without signal and only the people who did the route can add them.
 */
export interface PendingPhoto {
  routeId: number;
  /** Local file (copied out of the camera cache so it survives). */
  uri: string;
  name: string;
  lat: number;
  lng: number;
  /** Distance along the route (m) where it was taken. */
  alongM: number;
  takenAt: number;
  /** Route name, to show the photo in the pending list. */
  routeTitle?: string;
  /** The walk is finished: upload automatically as soon as there's signal. */
  ready?: boolean;
}

const FILE_NAME = "rumio-pending-photos.json";
const file = () => new File(Paths.document, FILE_NAME);

async function readAll(): Promise<PendingPhoto[]> {
  try {
    const f = file();
    if (!f.exists) return [];
    const raw = JSON.parse(await f.text());
    return Array.isArray(raw) ? (raw as PendingPhoto[]) : [];
  } catch {
    return [];
  }
}

function writeAll(items: PendingPhoto[]): void {
  try {
    const f = file();
    if (!f.exists) f.create();
    f.write(JSON.stringify(items));
  } catch {
    // Best effort: losing the queue must never break navigation.
  }
}

export async function listPending(routeId: number): Promise<PendingPhoto[]> {
  return (await readAll()).filter((p) => p.routeId === routeId);
}

export async function addPending(
  routeId: number,
  src: { uri: string; name: string },
  at: { lat: number; lng: number; alongM: number },
  routeTitle?: string,
): Promise<PendingPhoto> {
  const name = `pending-${routeId}-${Date.now()}.jpg`;
  let uri = src.uri;
  try {
    const dest = new File(Paths.document, name);
    new File(src.uri).copy(dest);
    uri = dest.uri;
  } catch {
    // Keep the original URI if the copy fails.
  }
  const item: PendingPhoto = { routeId, uri, name, ...at, takenAt: Date.now(), routeTitle };
  writeAll([...(await readAll()), item]);
  return item;
}

export async function removePending(item: PendingPhoto): Promise<void> {
  writeAll((await readAll()).filter((p) => p.takenAt !== item.takenAt));
  try {
    const f = new File(item.uri);
    if (f.exists) f.delete();
  } catch {
    // ignore
  }
}

/** Upload every queued photo of a route; failed ones stay queued. Returns how many went up. */
export async function flushPending(
  routeId: number,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  let sent = 0;
  const items = await listPending(routeId);
  let done = 0;
  onProgress?.(0, items.length);
  for (const p of items) {
    try {
      await uploadRoutePhoto(routeId, () => {
        const form = photoFormData({ uri: p.uri, name: p.name, type: "image/jpeg" });
        form.append("point", JSON.stringify({ type: "Point", coordinates: [p.lng, p.lat] }));
        return form;
      });
      await removePending(p);
      sent++;
    } catch {
      // Keep it for next time.
    }
    done++;
    onProgress?.(done, items.length);
  }
  return sent;
}

/** Every photo still waiting to be uploaded, newest first. */
export async function listAllPending(): Promise<PendingPhoto[]> {
  return (await readAll()).sort((a, b) => b.takenAt - a.takenAt);
}

/** The walk on this route is over: its photos may upload on their own. */
export async function markRouteReady(routeId: number): Promise<void> {
  const all = await readAll();
  if (!all.some((p) => p.routeId === routeId && !p.ready)) return;
  writeAll(all.map((p) => (p.routeId === routeId ? { ...p, ready: true } : p)));
}

/**
 * Mark the route as done (photos can only be added by people who did it) and
 * upload its photos. Failed ones stay queued. Returns how many went up.
 */
export async function uploadRoutePhotos(
  routeId: number,
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  await completeRoute(routeId).catch(() => undefined); // already done / offline
  return flushPending(routeId, onProgress);
}

let syncing = false;
/** Upload the photos of finished walks; called when the app opens / comes back. */
export async function syncReadyPhotos(): Promise<number> {
  if (syncing) return 0;
  syncing = true;
  try {
    const ids = [...new Set((await readAll()).filter((p) => p.ready).map((p) => p.routeId))];
    let sent = 0;
    for (const id of ids) sent += await uploadRoutePhotos(id);
    return sent;
  } finally {
    syncing = false;
  }
}
