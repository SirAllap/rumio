import { recordedMinutes, routeMinutes } from "./format";
import type { RouteListItem } from "./types";

/** Pure helpers behind the Activity history screen (grouping, totals, records). */

const MONTHS = {
  es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
} as const;

export type Lang = "es" | "en";

export interface Totals {
  count: number;
  km: number;
  climbM: number;
  minutes: number;
}

export interface MonthGroup extends Totals {
  /** "YYYY-MM", sortable. */
  key: string;
  label: string;
  routes: RouteListItem[];
}

export interface Records {
  longest: RouteListItem | null;
  mostClimb: RouteListItem | null;
  longestTime: RouteListItem | null;
}

/** When it was walked; the day it was saved for lists from an older server. */
export function walkedOn(r: RouteListItem): string {
  return r.completed_on ? `${r.completed_on}T12:00:00` : r.created_at;
}

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string, lang: Lang): string {
  const [y, m] = key.split("-").map(Number);
  return `${MONTHS[lang][m - 1]} ${y}`;
}

export function totalsOf(routes: RouteListItem[]): Totals {
  return routes.reduce<Totals>(
    (t, r) => ({
      count: t.count + 1,
      km: t.km + (r.distance_km || 0),
      climbM: t.climbM + (r.elevation_gain_m || 0),
      minutes: t.minutes + routeMinutes(r),
    }),
    { count: 0, km: 0, climbM: 0, minutes: 0 },
  );
}

/** Routes grouped by the month they were walked, newest month first. */
export function groupByMonth(routes: RouteListItem[], lang: Lang = "es"): MonthGroup[] {
  const buckets = new Map<string, RouteListItem[]>();
  for (const r of routes) {
    const d = new Date(walkedOn(r));
    if (Number.isNaN(d.getTime())) continue;
    const key = monthKey(d);
    const list = buckets.get(key);
    if (list) list.push(r);
    else buckets.set(key, [r]);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([key, list]) => ({
      key,
      label: monthLabel(key, lang),
      routes: list.sort((a, b) => (walkedOn(a) < walkedOn(b) ? 1 : -1)),
      ...totalsOf(list),
    }));
}

function best(routes: RouteListItem[], value: (r: RouteListItem) => number): RouteListItem | null {
  let top: RouteListItem | null = null;
  for (const r of routes) {
    if (value(r) > 0 && (top === null || value(r) > value(top))) top = r;
  }
  return top;
}

export function personalRecords(routes: RouteListItem[]): Records {
  return {
    longest: best(routes, (r) => r.distance_km),
    mostClimb: best(routes, (r) => r.elevation_gain_m),
    longestTime: best(routes, recordedMinutes),
  };
}

/** Kilometres for each of the last `n` calendar months (oldest first), zeros included. */
export function recentMonthlyKm(
  groups: MonthGroup[],
  n = 6,
  now: Date = new Date(),
  lang: Lang = "es",
): { key: string; label: string; km: number }[] {
  const byKey = new Map(groups.map((g) => [g.key, g.km]));
  const out: { key: string; label: string; km: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = monthKey(d);
    out.push({ key, label: MONTHS[lang][d.getMonth()].slice(0, 3), km: byKey.get(key) ?? 0 });
  }
  return out;
}
