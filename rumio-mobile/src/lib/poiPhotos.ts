/**
 * Photos of a route's points of interest.
 *
 * The server sends, per point, walkers' own photos taken there and free
 * Wikimedia Commons photos (with author and licence). For points that are a real
 * named place it also sends the Google Maps place id; the phone then asks Google
 * for that place's photos (Google's terms: show them live, credited, never stored
 * on our server). Every photo carries the credit its licence or Google requires.
 */

import { tx } from "./i18n";
import type { Waypoint, WaypointPhoto } from "./types";

const KEY = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY || "";
export const GOOGLE_PHOTOS_ENABLED = !!KEY;
/** Google charges per photo shown: a few per place is plenty. */
export const GOOGLE_MAX = 6;

interface GPhoto {
  name: string;
  widthPx?: number;
  heightPx?: number;
  authorAttributions?: { displayName?: string; uri?: string }[];
}

export function googleMediaUrl(photoName: string, maxPx: number): string {
  return `https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=${maxPx}&maxHeightPx=${maxPx}&key=${encodeURIComponent(KEY)}`;
}

export function fromGoogle(photos: GPhoto[] | undefined): WaypointPhoto[] {
  return (photos ?? [])
    .filter((p) => p?.name)
    .slice(0, GOOGLE_MAX)
    .map((p) => {
      const a = p.authorAttributions?.[0];
      return {
        source: "google" as const,
        url: googleMediaUrl(p.name, 1600),
        thumb: googleMediaUrl(p.name, 400),
        author: a?.displayName ?? "",
        license: "",
        page: a?.uri ?? "",
      };
    });
}

/** Photos Google Maps has of a place (network; [] when Google isn't set up). */
export async function fetchGooglePlacePhotos(placeId: string, timeoutMs = 12000): Promise<WaypointPhoto[]> {
  if (!KEY || !placeId) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
      headers: { "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": "photos" },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { photos?: GPhoto[] };
    return fromGoogle(data.photos);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** What Google Maps knows about a place you tap on the map (its own labels). */
export interface GooglePlace {
  id: string;
  name: string;
  kind: string;
  rating: number | null;
  ratings: number;
  summary: string;
  address: string;
  mapsUrl: string;
  photos: WaypointPhoto[];
}

interface GPlaceData {
  displayName?: { text?: string };
  primaryTypeDisplayName?: { text?: string };
  rating?: number;
  userRatingCount?: number;
  editorialSummary?: { text?: string };
  shortFormattedAddress?: string;
  googleMapsUri?: string;
  photos?: GPhoto[];
}

/** A Google Maps link for a place (works without our key). */
export function googleMapsLink(placeId: string, name: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name || "place")}&query_place_id=${encodeURIComponent(placeId)}`;
}

export function parseGooglePlace(placeId: string, fallbackName: string, data: GPlaceData | null): GooglePlace {
  return {
    id: placeId,
    name: data?.displayName?.text || fallbackName,
    kind: data?.primaryTypeDisplayName?.text || "",
    rating: typeof data?.rating === "number" ? data.rating : null,
    ratings: data?.userRatingCount ?? 0,
    summary: data?.editorialSummary?.text || "",
    address: data?.shortFormattedAddress || "",
    mapsUrl: data?.googleMapsUri || googleMapsLink(placeId, fallbackName),
    photos: fromGoogle(data?.photos),
  };
}

const PLACE_FIELDS =
  "displayName,primaryTypeDisplayName,rating,userRatingCount,editorialSummary,shortFormattedAddress,googleMapsUri,photos";

/** Details of a place tapped on the map; without the key, just its name and a Maps link. */
export async function fetchGooglePlace(placeId: string, name: string, lang: string, timeoutMs = 12000): Promise<GooglePlace> {
  if (!KEY || !placeId) return parseGooglePlace(placeId, name, null);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(
      `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=${encodeURIComponent(lang)}`,
      { headers: { "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": PLACE_FIELDS }, signal: ctrl.signal },
    );
    return parseGooglePlace(placeId, name, res.ok ? ((await res.json()) as GPlaceData) : null);
  } catch {
    return parseGooglePlace(placeId, name, null);
  } finally {
    clearTimeout(timer);
  }
}

/** Every photo of a point, best first: walkers' own, the owner's, free, Google. */
export function poiPhotos(w: Waypoint, google: WaypointPhoto[] = []): WaypointPhoto[] {
  const own: WaypointPhoto[] = w.photo
    ? [{ source: "rumio", url: w.photo, thumb: w.photo, author: "", license: "", page: "" }]
    : [];
  const server = Array.isArray(w.photos) ? w.photos.filter((p) => p && p.url) : [];
  const seen = new Set<string>();
  return [...server.filter((p) => p.source === "rumio"), ...own, ...server.filter((p) => p.source !== "rumio"), ...google].filter(
    (p) => (seen.has(p.url) ? false : (seen.add(p.url), true)),
  );
}

/** "Foto: Ana · CC BY-SA 4.0 · Wikimedia Commons" — what each source asks us to show. */
export function photoCredit(p: WaypointPhoto): string {
  const by = p.author.trim();
  if (p.source === "rumio") return by ? tx(`by @${by}`, `de @${by}`) : tx("Route photo", "Foto de la ruta");
  if (p.source === "commons")
    return [by ? tx(`Photo: ${by}`, `Foto: ${by}`) : "", p.license, "Wikimedia Commons"].filter(Boolean).join(" · ");
  return [by ? tx(`Photo: ${by}`, `Foto: ${by}`) : "", "Google Maps"].filter(Boolean).join(" · ");
}

/** "1 foto" / "3 fotos". */
export function photoCount(n: number): string {
  return n === 1 ? tx("1 photo", "1 foto") : tx(`${n} photos`, `${n} fotos`);
}
