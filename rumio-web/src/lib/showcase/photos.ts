/**
 * Photos for the showcase come from Google Maps contributors. They can't be
 * stored or rehosted, so they are fetched at request time through the Places
 * API (New) and always shown with their author, as Google's terms require.
 * Without GOOGLE_PLACES_API_KEY the pages fall back to the route's map image.
 */

export interface Photo {
  src: string;
  author: string;
  authorUri?: string;
  caption: string;
}

/** Width buckets keep the CDN cache small and hit-friendly. */
export const PHOTO_WIDTHS = [480, 960, 1600] as const;
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];

export const PHOTO_NAME = /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/;

interface PlacePhotos {
  photos?: { name: string; authorAttributions?: { displayName?: string; uri?: string }[] }[];
}

export function placesKey(): string | undefined {
  return process.env.GOOGLE_PLACES_API_KEY || undefined;
}

export async function placePhoto(
  placeId: string | undefined,
  caption: string,
  index = 0,
  width: PhotoWidth = 960,
): Promise<Photo | null> {
  const key = placesKey();
  if (!key || !placeId || !/^[A-Za-z0-9_-]+$/.test(placeId)) return null;
  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}?languageCode=es`, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "photos" },
      next: { revalidate: 86400 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as PlacePhotos;
    const list = data.photos ?? [];
    const p = list[Math.min(index, list.length - 1)];
    if (!p || !PHOTO_NAME.test(p.name)) return null;
    const a = p.authorAttributions?.[0];
    return {
      src: `/api/place-photo?n=${encodeURIComponent(p.name)}&w=${width}`,
      author: a?.displayName || "Google Maps",
      authorUri: a?.uri,
      caption,
    };
  } catch {
    return null;
  }
}
