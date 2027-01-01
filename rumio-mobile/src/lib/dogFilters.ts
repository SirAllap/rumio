import { tx } from "./i18n";
import type { RouteDogs, RouteFilters } from "./types";

/** The "Con perros" chips in Explore, in order. */
export const DOG_FILTERS = [
  { key: "dogs_water", icon: "water-outline", label: () => tx("With water", "Con agua") },
  { key: "dogs_shade", icon: "leaf-outline", label: () => tx("With shade", "Con sombra") },
  { key: "dogs_no_blockers", icon: "grid-outline", label: () => tx("No cattle grids", "Sin pasos canadienses") },
  { key: "dogs_today", icon: "paw-outline", label: () => tx("Good today", "Apta hoy") },
] as const;

export type DogFilterKey = (typeof DOG_FILTERS)[number]["key"];

/** Hot enough that a dog needs water on the way (measured now, or by the month). */
export function isHotDay(now: Date, tempC?: number | null): boolean {
  if (tempC != null) return tempC >= 24;
  const m = now.getMonth() + 1;
  return m >= 6 && m <= 9;
}

/** Processionary caterpillars come down from the pines (worst Feb–May). */
export function processionaryPeak(now: Date): boolean {
  const m = now.getMonth() + 1;
  return m >= 2 && m <= 5;
}

/**
 * Turn the app's dog filters into the API's. "Apta hoy" means: dogs allowed,
 * no live warnings that rule today out (poison, processionary, hunt, ban sign),
 * no pine woods in processionary season, and water on the way when it's hot.
 */
export function dogQuery(f: RouteFilters, now: Date = new Date()): RouteFilters {
  const { dogs_today, dogs_hot, ...rest } = f;
  const out: RouteFilters = { ...rest };
  for (const k of ["dogs_water", "dogs_shade", "dogs_no_blockers"] as const) if (!out[k]) delete out[k];
  if (dogs_today) {
    out.dogs_allowed = true;
    out.dogs_no_alerts = true;
    if (processionaryPeak(now)) out.dogs_no_pine = true;
    if (dogs_hot ?? isHotDay(now)) out.dogs_water = true;
  }
  return out;
}

/** How many dog chips are on (for the Filters badge). */
export function dogFilterCount(f: RouteFilters): number {
  return DOG_FILTERS.filter((d) => f[d.key]).length;
}

/** The card's little dog line, or null when the route hasn't been checked. */
export function dogCardBadge(d: RouteDogs | null | undefined): { text: string; icon: "paw-outline" | "ban-outline"; good: boolean } | null {
  if (!d) return null;
  if (d.banned) return { text: tx("No dogs", "Sin perros"), icon: "ban-outline", good: false };
  const bits: string[] = [];
  if (d.water) bits.push(tx("water", "agua"));
  if (d.shade) bits.push(tx("shade", "sombra"));
  if (d.blockers) bits.push(tx(`${d.blockers} cattle grid${d.blockers > 1 ? "s" : ""}`, `${d.blockers} paso${d.blockers > 1 ? "s" : ""} canadiense${d.blockers > 1 ? "s" : ""}`));
  if (d.pasture && !d.blockers) bits.push(tx("livestock", "ganado"));
  const good = !!d.water && !d.blockers;
  if (!bits.length) return null;
  const text = bits.join(", ");
  return { text: text[0].toUpperCase() + text.slice(1), icon: "paw-outline", good };
}
