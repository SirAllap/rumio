import { routeDetail, type ShowcaseRoute, type ShowcaseRouteDetail } from "./data";
import { COVER_IDX } from "./editorial";
import { distanceKm } from "./figures";
import { cardModel, type CardModel } from "./model";
import { placePhoto, type Photo, type PhotoWidth } from "./photos";

/** Cover photo of a route: the chosen guide photo's first Google Maps photo. */
export async function coverPhoto(d: ShowcaseRouteDetail | null | undefined, width: PhotoWidth = 960, idx?: number): Promise<Photo | null> {
  const photos = d?.guide?.photos ?? [];
  if (!photos.length) return null;
  const i = Math.min(idx ?? COVER_IDX[d!.id] ?? 0, photos.length - 1);
  const p = photos[i];
  return placePhoto(p.place_id, p.caption ?? "", 0, width);
}

export async function loadCards(
  routes: ShowcaseRoute[],
  opts: { width?: PhotoWidth; from?: [number, number] } = {},
): Promise<CardModel[]> {
  return Promise.all(
    routes.map(async (r) => {
      const d = await routeDetail(r.id);
      const photo = await coverPhoto(d, opts.width ?? 960);
      const nearKm =
        opts.from && r.start_point ? distanceKm(opts.from, r.start_point.coordinates as [number, number]) : undefined;
      return cardModel(r, d, photo, { nearKm });
    }),
  );
}
