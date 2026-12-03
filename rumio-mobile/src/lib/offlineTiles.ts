import { Directory, File, Paths } from "expo-file-system";

import { tilesForTrack } from "./tileMath";

/**
 * Offline topographic map tiles (Thunderforest "Outdoors": contours, paths,
 * springs…). Thunderforest's terms allow caching tiles on the device for
 * offline use. Needs a free API key baked in at build time
 * (EXPO_PUBLIC_THUNDERFOREST_KEY); without it the feature stays off.
 */
const KEY = process.env.EXPO_PUBLIC_THUNDERFOREST_KEY ?? "";
export const OFFLINE_MAPS_ENABLED = KEY.length > 0;

const STYLE = "outdoors";
const Z_MIN = 11;
const Z_MAX = 16;
const MAX_TILES = 2500; // ~25-40 MB worst case; a typical day hike is a few hundred

const root = () => new Directory(Paths.document, "tiles", STYLE);
const marker = (routeId: number | string) => new File(Paths.document, "tiles", `route-${routeId}.json`);

/** Template for react-native-maps <LocalTile> (absolute path, no scheme). */
export function localTileTemplate(): string {
  return `${root().uri.replace(/^file:\/\//, "").replace(/\/$/, "")}/{z}/{x}/{y}.png`;
}

/** Online template for <UrlTile> (same look when there's signal). */
export function onlineTileTemplate(): string {
  return `https://tile.thunderforest.com/${STYLE}/{z}/{x}/{y}.png?apikey=${KEY}`;
}

export function hasOfflineTiles(routeId: number | string): boolean {
  try {
    return marker(routeId).exists;
  } catch {
    return false;
  }
}

/** Download (or top up) the map around a route. Returns how many tiles are on the phone. */
export async function downloadRouteTiles(
  routeId: number | string,
  points: { latitude: number; longitude: number }[],
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  if (!OFFLINE_MAPS_ENABLED) return 0;
  const tiles = tilesForTrack(points, Z_MIN, Z_MAX).slice(0, MAX_TILES);
  let done = 0;
  let ok = 0;
  const queue = tiles.slice();
  const worker = async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      try {
        const dir = new Directory(root(), String(t.z), String(t.x));
        dir.create({ intermediates: true, idempotent: true });
        const f = new File(dir, `${t.y}.png`);
        if (!f.exists) {
          await File.downloadFileAsync(
            `https://tile.thunderforest.com/${STYLE}/${t.z}/${t.x}/${t.y}.png?apikey=${KEY}`,
            f,
            { idempotent: true },
          );
        }
        ok++;
      } catch {
        // a missing tile just shows blank there
      }
      done++;
      onProgress?.(done, tiles.length);
    }
  };
  // A few downloads in parallel — polite to the server, fast enough.
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (ok > 0) {
    try {
      const m = marker(routeId);
      if (!m.exists) m.create({ intermediates: true });
      m.write(JSON.stringify({ tiles: ok, at: Date.now() }));
    } catch {
      // ignore
    }
  }
  return ok;
}

export function removeRouteTilesMarker(routeId: number | string): void {
  try {
    const m = marker(routeId);
    if (m.exists) m.delete();
  } catch {
    // tiles are shared between routes, so only the marker goes
  }
}
