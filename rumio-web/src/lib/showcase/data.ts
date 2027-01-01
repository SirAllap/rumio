import { API_URL } from "@/lib/api";
import type { GeoLineString, GeoPoint, Paginated, Review, ConditionReport } from "@/lib/types";

import { PROVINCES } from "./editorial";
import type { Profile } from "./figures";

/** Dog flags on route cards (null until the route was checked against OSM). */
export interface DogFlags {
  water: boolean;
  shade: boolean;
  blockers: number;
  banned: boolean;
  pasture: boolean;
  pine: boolean;
}

export interface DogDetails extends DogFlags {
  water_km: number[];
  river_km: number;
  longest_dry_km: number | null;
  carry: number;
  cliffs: number;
  roads: number;
  area: string | null;
}

export interface GuidePhoto {
  caption?: string;
  place_id?: string;
}

export interface Guide {
  summary?: string;
  highlights?: string[];
  warnings?: string[];
  stages?: { title: string; text: string }[];
  photos?: GuidePhoto[];
  sources?: { url: string; title: string }[];
  start?: { lat?: number; lng?: number; text?: string; parking?: string; place_id?: string };
  facts?: {
    dogs?: string;
    water?: string;
    permit?: string;
    season?: string;
    signposted?: boolean;
    best_months?: number[];
    duration_text?: string;
  };
}

export interface ShowcaseRoute {
  id: number;
  title: string;
  user: string;
  activity_type: string;
  difficulty: string;
  route_type: string;
  region: string | null;
  province: string | null;
  featured_rank: number | null;
  featured_blurb: string;
  distance_km: number;
  duration_min: number;
  elevation_gain_m: number;
  thumbnail: string | null;
  start_point: GeoPoint | null;
  rating_avg: number | null;
  rating_count: number;
  dogs: DogFlags | null;
}

export interface ShowcaseRouteDetail extends Omit<ShowcaseRoute, "dogs" | "rating_count"> {
  description: string;
  path: GeoLineString | null;
  elevation_profile: Profile;
  guide: Guide;
  /** Closest public car park in OpenStreetMap ({} when there is none). */
  parking?: { lat?: number; lng?: number; dist_m?: number; name?: string; fee?: boolean; capacity?: number };
  dogs: DogDetails | null;
  waypoints?: { name: string; google_place_id?: string }[];
  reviews_count: number;
  completions_count: number;
  likes_count: number;
  is_liked: boolean;
  is_saved: boolean;
  is_completed: boolean;
  my_rating: number | null;
  crowd: { count: number; timed: number; median_min: number | null; months: number[] };
  latest_condition: { status: string; status_label: string; note: string; created_at: string } | null;
  photos: { id: number; photo: string; user: string }[];
  is_public: boolean;
}

const REVALIDATE = 3600;

async function get<T>(path: string, revalidate = REVALIDATE): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}${path}`, { next: { revalidate } });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function featuredRoutes(region = "andalucia"): Promise<ShowcaseRoute[]> {
  const data = await get<Paginated<ShowcaseRoute>>(`/api/routes/?featured=1&region=${region}`);
  return data?.results ?? [];
}

/** API filters behind each list filter pill. */
export const FILTERS: Record<string, { label: string; params: Record<string, string> }> = {
  "con-perro": { label: "Con perro", params: { dogs_allowed: "1" } },
  "con-agua": { label: "Con agua", params: { dogs_water: "1" } },
  "con-sombra": { label: "Con sombra", params: { dogs_shade: "1" } },
  faciles: { label: "Fáciles", params: { difficulty: "easy" } },
  moderadas: { label: "Moderadas", params: { difficulty: "moderate" } },
  dificiles: { label: "Difíciles", params: { difficulty: "hard" } },
  circulares: { label: "Circulares", params: { route_type: "loop" } },
  cortas: { label: "Menos de 2 h", params: { max_distance: "7", max_elevation: "300" } },
};

export interface ListQuery {
  province?: string;
  filter?: string;
  q?: string;
  near?: [number, number];
  page?: number;
}

export async function listShowcase(query: ListQuery) {
  const p = new URLSearchParams({ region: "andalucia", activity_type: "hiking,walking" });
  if (query.province) p.set("province", query.province);
  if (query.filter && FILTERS[query.filter]) for (const [k, v] of Object.entries(FILTERS[query.filter].params)) p.set(k, v);
  if (query.q) p.set("search", query.q);
  if (query.near) {
    p.set("near", `${query.near[0]},${query.near[1]}`);
    p.set("radius_km", "40");
    p.set("ordering", "near");
  } else {
    p.set("ordering", "popular");
  }
  if (query.page && query.page > 1) p.set("page", String(query.page));
  return get<Paginated<ShowcaseRoute>>(`/api/routes/?${p}`, query.q || query.near ? 300 : REVALIDATE);
}

export async function regionCount(region = "andalucia"): Promise<number> {
  const data = await get<Paginated<unknown>>(`/api/routes/?region=${region}&activity_type=hiking,walking&ordering=popular`, 600);
  return data?.count ?? 0;
}

export async function routeDetail(id: number | string): Promise<ShowcaseRouteDetail | null> {
  return get<ShowcaseRouteDetail>(`/api/routes/${id}/`, 600);
}

/** Details for several routes at once (cards need the profile for honest climbs). */
export async function routeDetails(ids: number[]): Promise<Map<number, ShowcaseRouteDetail>> {
  const rows = await Promise.all(ids.map((id) => routeDetail(id)));
  return new Map(rows.filter((r): r is ShowcaseRouteDetail => !!r).map((r) => [r.id, r]));
}

export async function nearbyRoutes(id: number): Promise<ShowcaseRoute[]> {
  const data = await get<ShowcaseRoute[] | Paginated<ShowcaseRoute>>(`/api/routes/${id}/nearby/`, 3600);
  if (!data) return [];
  return Array.isArray(data) ? data : data.results;
}

export async function routeReviews(id: number): Promise<Review[]> {
  const data = await get<Review[] | Paginated<Review>>(`/api/routes/${id}/reviews/`, 300);
  if (!data) return [];
  return Array.isArray(data) ? data : data.results;
}

export async function routeConditions(id: number): Promise<ConditionReport[]> {
  const data = await get<ConditionReport[] | Paginated<ConditionReport>>(`/api/routes/${id}/conditions/`, 300);
  if (!data) return [];
  return Array.isArray(data) ? data : data.results;
}

/** Route count per Andalusian province (one cached count query each). */
export async function provinceCounts(): Promise<Record<string, number>> {
  const counts = await Promise.all(
    PROVINCES.map(async (p) => {
      const data = await get<Paginated<unknown>>(
        `/api/routes/?region=andalucia&activity_type=hiking,walking&province=${p.key}&ordering=popular`,
        600,
      );
      return [p.key, data?.count ?? 0] as const;
    }),
  );
  return Object.fromEntries(counts);
}

export interface Forecast {
  days: { date: string; code: number; tmax: number; tmin: number; rain: number; sunset: string }[];
}

/** Four-day forecast with sunset at the route start (Open-Meteo, no key). */
export async function forecast(lat: number, lng: number): Promise<Forecast | null> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunset` +
    `&timezone=Europe%2FMadrid&forecast_days=4`;
  try {
    const res = await fetch(url, { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    const d = (await res.json()) as {
      daily: {
        time: string[];
        weather_code: number[];
        temperature_2m_max: number[];
        temperature_2m_min: number[];
        precipitation_probability_max: (number | null)[];
        sunset: string[];
      };
    };
    return {
      days: d.daily.time.map((date, i) => ({
        date,
        code: d.daily.weather_code[i],
        tmax: Math.round(d.daily.temperature_2m_max[i]),
        tmin: Math.round(d.daily.temperature_2m_min[i]),
        rain: d.daily.precipitation_probability_max[i] ?? 0,
        sunset: d.daily.sunset[i].slice(-5),
      })),
    };
  } catch {
    return null;
  }
}
