import { formatDistance } from "./format";
import { tx } from "./i18n";
import type { ParkingSpot, RouteDetail } from "./types";

/** The route's car park, if we know one. */
export const parkingOf = (r: Pick<RouteDetail, "parking"> | null | undefined): ParkingSpot | null =>
  r?.parking && "lat" in r.parking ? (r.parking as ParkingSpot) : null;

/** "A 110 m del inicio, gratis, 20 plazas" */
export function parkingFacts(p: ParkingSpot): string {
  return [
    p.dist_m < 50 ? tx("Right at the start", "En el mismo inicio") : tx(`${formatDistance(p.dist_m / 1000)} from the start`, `A ${formatDistance(p.dist_m / 1000)} del inicio`),
    p.fee == null ? null : p.fee ? tx("paid", "de pago") : tx("free", "gratis"),
    p.capacity ? tx(`${p.capacity} spaces`, `${p.capacity} plazas`) : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Google Maps, searching for car parks around the start. */
export const searchParkingUrl = (lat: number, lng: number): string =>
  `https://www.google.com/maps/search/${encodeURIComponent(tx("parking", "aparcamiento"))}/@${lat.toFixed(5)},${lng.toFixed(5)},16z`;
