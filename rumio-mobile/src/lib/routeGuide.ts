/** Pure helpers for route guides (components/RouteGuide.tsx). */
import type { RouteCrowd, RouteGuide, WaypointPhoto } from "./types";

export type RouteDetailGuide = RouteGuide | Record<string, never> | undefined;

export function hasGuide(g: RouteDetailGuide): g is RouteGuide {
  return !!g && typeof (g as RouteGuide).summary === "string" && (g as RouteGuide).summary.length > 0;
}


/** Google charges per photo: a few per place, a handful in total. */
const PER_PLACE = 4;
const MAX_PHOTOS = 10;

export interface CarouselPhoto extends WaypointPhoto {
  caption: string;
}

/** Pure: interleave each place's photos (1st of each, then 2nd…) so the first swipes show different spots. */
export function interleavePhotos(groups: { caption: string; photos: WaypointPhoto[] }[]): CarouselPhoto[] {
  const out: CarouselPhoto[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < PER_PLACE; i++) {
    for (const g of groups) {
      const p = g.photos[i];
      if (p && !seen.has(p.url)) {
        seen.add(p.url);
        out.push({ ...p, caption: g.caption });
      }
    }
  }
  return out.slice(0, MAX_PHOTOS);
}

/** "3 h 15 min" / "45 min". */
export function hm(min: number): string {
  const m = Math.round(min);
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Pure: the month bars to draw — walkers' own months once there are a few, else the guide's best months. */
export function monthBars(crowd: RouteCrowd | undefined, best: number[] | undefined): { values: number[]; fromPeople: boolean } | null {
  const months = crowd?.months ?? [];
  const total = months.reduce((a, b) => a + b, 0);
  if (total >= 3 && months.length === 12) return { values: months, fromPeople: true };
  if (best?.length) return { values: Array.from({ length: 12 }, (_, i) => (best.includes(i + 1) ? 1 : 0)), fromPeople: false };
  return null;
}
