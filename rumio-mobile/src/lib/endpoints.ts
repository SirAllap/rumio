import { haversine, type LatLng } from "./gpx";

/** Name of the route's point of interest nearest to `end` (within `maxM`), tidied for a button label. */
export function endpointName(
  waypoints: { name: string; point?: { coordinates?: [number, number] } | null }[],
  end: LatLng | undefined,
  maxM = 300,
): string | null {
  if (!end) return null;
  let best: { name: string; d: number } | null = null;
  for (const w of waypoints) {
    const c = w.point?.coordinates;
    if (!c || c.length !== 2 || !w.name) continue;
    const d = haversine(end, { latitude: c[1], longitude: c[0] });
    if (d <= maxM && (!best || d < best.d)) best = { name: w.name, d };
  }
  if (!best) return null;
  // "Inicio · Panel del sendero (El Bosque)" → "Panel del sendero (El Bosque)"
  return best.name.replace(/^\s*(inicio|final|start|end|finish)\s*[·:\-–]\s*/i, "").trim() || null;
}
