/**
 * Walkers' warnings for dog owners on a route: what each kind means, how long
 * it lasts (mirrors DogReport.TTL_DAYS in rumio-api) and what to do.
 */
import { cumulativeDistances, distanceAlong, nearestOnPath, type LatLng } from "./gpx";
import { tx } from "./i18n";
import type { DogReport, DogReportKind } from "./types";

export interface DogReportKindInfo {
  kind: DogReportKind;
  icon: string;
  label: () => string;
  /** What to do about it, for whoever reads it. */
  todo: () => string;
  /** Days a report stays shown. */
  days: number;
  /** Serious enough to put at the top in amber. */
  warn: boolean;
}

export const DOG_REPORT_KINDS: DogReportKindInfo[] = [
  { kind: "processionary", icon: "🐛", days: 30, warn: true, label: () => tx("Processionary caterpillars", "Procesionaria"), todo: () => tx("Keep them on the leash near the pines; don't let them sniff the ground.", "Atados cerca de los pinos; que no olfateen el suelo.") },
  { kind: "poison", icon: "☠️", days: 30, warn: true, label: () => tx("Poison baits", "Cebos / veneno"), todo: () => tx("On the leash and muzzle if they pick things up. Vomiting or tremors: vet now.", "Atados, y bozal si cogen cosas del suelo. Vómitos o temblores: veterinario ya.") },
  { kind: "hunting", icon: "🎯", days: 2, warn: true, label: () => tx("Hunting today", "Cacería"), todo: () => tx("Bright vest on them, leash, and stay on the path.", "Chaleco llamativo, atados y por el camino.") },
  { kind: "guard_dogs", icon: "🐕‍🦺", days: 60, warn: true, label: () => tx("Guard dogs (mastiffs)", "Mastines"), todo: () => tx("Leash short, walk on calmly, don't stare or run.", "Correa corta, pasa tranquilo, sin mirarlos ni correr.") },
  { kind: "livestock", icon: "🐄", days: 7, warn: true, label: () => tx("Livestock loose", "Ganado suelto"), todo: () => tx("On the leash, wide berth; if cattle come at you, let go of the leash.", "Atados y dando rodeo; si las vacas vienen, suelta la correa.") },
  { kind: "no_gate", icon: "🚧", days: 365, warn: false, label: () => tx("Cattle grid without a gate", "Paso canadiense sin puerta"), todo: () => tx("You'll have to carry them over it.", "Tendrás que cogerlos en brazos.") },
  { kind: "dry_fountain", icon: "🚱", days: 30, warn: false, label: () => tx("Fountain dry", "Fuente seca"), todo: () => tx("Carry all their water.", "Lleva toda su agua.") },
  { kind: "water_ok", icon: "💧", days: 30, warn: false, label: () => tx("Fountain running", "Fuente con agua"), todo: () => tx("Good place to fill the bowl.", "Buen sitio para rellenar el cuenco.") },
  { kind: "foxtails", icon: "🌾", days: 30, warn: false, label: () => tx("Grass awns", "Espigas"), todo: () => tx("Check paws, ears and nose afterwards.", "Revisa patas, orejas y nariz al acabar.") },
  { kind: "banned_sign", icon: "🚫", days: 365, warn: true, label: () => tx("'No dogs' sign", "Cartel de prohibido perros"), todo: () => tx("Check the rules before going.", "Comprueba la normativa antes de ir.") },
  { kind: "other", icon: "🐾", days: 14, warn: false, label: () => tx("Other", "Otro"), todo: () => "" },
];

export function kindInfo(kind: DogReportKind): DogReportKindInfo {
  return DOG_REPORT_KINDS.find((k) => k.kind === kind) ?? DOG_REPORT_KINDS[DOG_REPORT_KINDS.length - 1];
}

/** "today", "yesterday", "3 days ago". */
export function ageLabel(iso: string, now: Date): string {
  const d = new Date(iso);
  const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate());
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days <= 0) return tx("today", "hoy");
  if (days === 1) return tx("yesterday", "ayer");
  return tx(`${days} days ago`, `hace ${days} días`);
}

/** Still current (the server already filters; this covers a cached list). */
export function isLive(r: DogReport, now: Date): boolean {
  return now.getTime() - new Date(r.created_at).getTime() < kindInfo(r.kind).days * 86_400_000;
}

/** Warnings first, then newest. */
export function sortReports(list: DogReport[], now: Date): DogReport[] {
  return list
    .filter((r) => isLive(r, now))
    .sort((a, b) => Number(kindInfo(b.kind).warn) - Number(kindInfo(a.kind).warn) || b.created_at.localeCompare(a.created_at));
}

/** Reports with a km on the route, as points to warn about while walking. */
export function reportSpots(list: DogReport[], now: Date): { km: number; report: DogReport }[] {
  return sortReports(list, now)
    .filter((r) => r.km != null && kindInfo(r.kind).warn)
    .map((r) => ({ km: r.km as number, report: r }))
    .sort((a, b) => a.km - b.km);
}

/** Where you are on the route (km), when you're on it (within 150 m). */
export function kmOnTrack(p: LatLng, track: LatLng[]): number | null {
  if (track.length < 2) return null;
  const n = nearestOnPath(p, track);
  if (n.distanceM > 150) return null;
  return Math.round(distanceAlong(track, n, cumulativeDistances(track)) / 100) / 10;
}
