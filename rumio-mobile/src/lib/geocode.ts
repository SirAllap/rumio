/**
 * Place-name search for Explore ("Andalucía", "Madrid", …).
 *
 * Routes only carry a title/description, not a region, so a text search for a
 * place finds nothing. When a text search is empty we resolve the text to a
 * bounding box via OpenStreetMap Nominatim and list the routes inside it.
 * (Only the typed search text is sent, never the user's location.)
 */

export interface Place {
  label: string;
  /** "minLng,minLat,maxLng,maxLat" — the API's `bbox` filter format. */
  bbox: string;
}

type NominatimHit = {
  display_name?: string;
  name?: string;
  boundingbox?: [string, string, string, string]; // [south, north, west, east]
};

/** Convert a Nominatim hit into a Place, or null when it has no usable box. */
export function placeFromHit(hit: NominatimHit | undefined): Place | null {
  const b = hit?.boundingbox;
  if (!b || b.length !== 4) return null;
  const [south, north, west, east] = b.map(Number);
  if (![south, north, west, east].every(Number.isFinite)) return null;
  const label = hit?.name || hit?.display_name?.split(",")[0] || "this area";
  return { label, bbox: `${west},${south},${east},${north}` };
}

export async function geocodePlace(
  query: string,
  signal?: AbortSignal,
): Promise<Place | null> {
  const q = query.trim();
  if (q.length < 3) return null;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`,
      { signal, headers: { Accept: "application/json" } },
    );
    if (!res.ok) return null;
    const hits = (await res.json()) as NominatimHit[];
    return placeFromHit(hits[0]);
  } catch {
    return null;
  }
}
