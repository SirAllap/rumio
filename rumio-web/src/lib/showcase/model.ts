/**
 * Turns API routes into the small view models the showcase components render.
 * All the "what do we honestly know about this route" rules live here.
 */
import type { ShowcaseRoute, ShowcaseRouteDetail } from "./data";
import { AREA, CARD_DIST, CARD_TIME, HOW, PROVINCE_BY_KEY, ROW_NOTE, TITLE_FIX } from "./editorial";
import { cleanTitle, climb, figures, hm, km, walkHours } from "./figures";
import type { Photo } from "./photos";

export const DIFF: Record<string, [string, string]> = {
  easy: ["Fácil", "var(--easy)"],
  moderate: ["Moderada", "var(--mod)"],
  hard: ["Difícil", "var(--hard)"],
  very_hard: ["Muy difícil", "var(--vhard)"],
  expert: ["Muy difícil", "var(--vhard)"],
};

export const TYPE: Record<string, string> = {
  loop: "Circular",
  out_and_back: "Ida y vuelta",
  point_to_point: "Lineal",
};

export type TagIcon = "dog" | "droplets" | "trees" | "ticket" | "signpost";

export interface CardModel {
  id: number;
  href: string;
  title: string;
  code: string;
  where: string;
  diffLabel: string;
  diffColor: string;
  unrated: boolean;
  dist: string;
  time: string;
  up: number;
  badge: string | null;
  dogBadge: string | null;
  photo: Photo | null;
  thumb: string | null;
  trace: { points: string; start: [number, number] } | null;
  /** Route row extras. */
  kind: string;
  blurb: string;
  tags: { icon: TagIcon; label: string; strong?: boolean }[];
  start: [number, number] | null;
  path: [number, number][] | null;
}

/** "A 110 m del inicio, gratis, 20 plazas" */
export function parkingFacts(p: NonNullable<ShowcaseRouteDetail["parking"]>): string {
  const d = p.dist_m ?? 0;
  return [
    d < 50 ? "en el mismo inicio" : `a ${d < 950 ? `${Math.round(d / 10) * 10} m` : "1 km"} del inicio`,
    p.fee === undefined ? "" : p.fee ? "de pago" : "gratis",
    p.capacity ? `${p.capacity} plazas` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

export function provinceName(key: string | null | undefined): string {
  if (!key) return "";
  return PROVINCE_BY_KEY[key]?.name ?? key.charAt(0).toUpperCase() + key.slice(1);
}

export function routeTitle(r: { id: number; title: string }): { title: string; code: string } {
  const t = cleanTitle(r.title);
  return { title: TITLE_FIX[r.id] ?? t.title, code: t.code };
}

function permitOf(d?: ShowcaseRouteDetail | null): string {
  return d?.guide?.facts?.permit ?? "";
}

export function needsPermit(d?: ShowcaseRouteDetail | null): boolean {
  const p = permitOf(d);
  return !!p && !p.includes("No hace");
}

export function dogsRefused(d?: ShowcaseRouteDetail | null): boolean {
  const g = d?.guide;
  if (!g) return false;
  return (g.facts?.dogs ?? "").includes("No admit") || (g.warnings ?? []).some((w) => /no se admiten perros/i.test(w));
}

/** Small SVG trace of the route for the card corner (100×80 box). */
export function traceOf(path: [number, number][] | null | undefined): CardModel["trace"] {
  if (!path || path.length < 2) return null;
  const step = Math.max(1, Math.floor(path.length / 120));
  const pts = path.filter((_, i) => i % step === 0).concat([path[path.length - 1]]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const s = Math.max(x1 - x0, (y1 - y0) * 1.25) || 1;
  const P = pts.map(([x, y]) => [
    ((x - x0) / s) * 100 + (100 - ((x1 - x0) / s) * 100) / 2,
    ((y1 - y) / s) * 80 + (80 - ((y1 - y0) / s) * 80) / 2,
  ]);
  return {
    points: P.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "),
    start: [Number(P[0][0].toFixed(1)), Number(P[0][1].toFixed(1))],
  };
}

export function cardModel(
  r: ShowcaseRoute,
  d: ShowcaseRouteDetail | null | undefined,
  photo: Photo | null,
  opts: { nearKm?: number } = {},
): CardModel {
  const { title, code } = routeTitle(r);
  const guide = d?.guide && Object.keys(d.guide).length ? d.guide : null;
  const prof = d?.elevation_profile ?? null;
  const unrated = !guide && !climb(prof);
  const [diffLabel, diffColor] = unrated ? ["Sin valorar", "unrated"] : (DIFF[r.difficulty] ?? DIFF.moderate);
  const f = figures({ id: r.id, route_type: r.route_type, distance_km: r.distance_km, elevation_profile: prof, duration_min: r.duration_min, elevation_gain_m: r.elevation_gain_m });
  // Without a profile, fall back to the stored climb when it looks sane.
  const up = f.estimated
    ? r.elevation_gain_m > 0 && r.elevation_gain_m < 130 * r.distance_km
      ? r.elevation_gain_m
      : 0
    : f.up;
  const time = f.estimated ? hm(walkHours(f.distanceKm, up)) : f.time;

  const permit = permitOf(d);
  const badge = needsPermit(d) ? (permit.startsWith("Entrada") ? "Con entrada" : "Con permiso") : null;
  const dogs = r.dogs;
  const refused = dogsRefused(d) || !!dogs?.banned;
  let dogBadge: string | null = null;
  if (!refused && !badge) {
    if (guide) dogBadge = "Perros: atados";
    else if (dogs) dogBadge = dogs.pasture ? "Perros: atados (ganado)" : "Perros: sin datos";
  }

  const how = HOW[r.id]?.mode;
  const kind =
    r.route_type === "point_to_point"
      ? how === "iv"
        ? "Lineal, ida y vuelta"
        : how === "ida"
          ? "Lineal, solo ida (subiendo)"
          : "Lineal"
      : (TYPE[r.route_type] ?? "");

  let blurb = r.featured_blurb || "";
  const note = ROW_NOTE[r.id];
  const c = climb(prof);
  if (note && c) blurb = `${blurb} ${note(c[1], hm(walkHours(r.distance_km, c[1])))}`.trim();
  if (!blurb) {
    const bits = [
      `${TYPE[r.route_type] === "Lineal" ? "Ruta lineal" : (TYPE[r.route_type] ?? "Ruta")} de ${km(r.distance_km)}${
        r.route_type === "point_to_point" ? " por sentido" : " en total"
      }`,
    ];
    if (dogs?.water) bits.push("con agua en el camino");
    if (dogs?.shade) bits.push("con tramos de sombra");
    if (dogs?.pasture) bits.push("cruza zonas de ganado: lleva al perro atado");
    blurb = bits.join(", ") + ".";
  }

  const tags: CardModel["tags"] = [];
  if (!refused && dogs && !needsPermit(d)) {
    tags.push(
      guide
        ? { icon: "dog", label: "Perros: atados", strong: true }
        : { icon: "dog", label: `Perros: ${dogs.pasture ? "atados (ganado)" : "sin datos"}` },
    );
  }
  if (dogs?.water && !(guide?.facts?.water ?? "").startsWith("Sin")) tags.push({ icon: "droplets", label: "Agua" });
  if (dogs?.shade) tags.push({ icon: "trees", label: "Sombra" });
  if (needsPermit(d)) tags.push({ icon: "ticket", label: "Con permiso" });
  if (code) tags.push({ icon: "signpost", label: code });

  const area = AREA[r.id];
  const prov = provinceName(r.province);
  const near = opts.nearKm !== undefined ? `A ${Math.max(1, Math.round(opts.nearKm))} km · ` : "";
  const start = r.start_point?.coordinates ?? null;
  const path = d?.path?.coordinates ?? null;

  return {
    id: r.id,
    href: `/routes/${r.id}`,
    title,
    code,
    where: near + [area, prov].filter(Boolean).join(" · "),
    diffLabel,
    diffColor,
    unrated,
    dist: CARD_DIST[r.id] ?? f.distanceLabel,
    time: CARD_TIME[r.id] ?? (unrated || f.estimated ? `≈${time}` : time),
    up,
    badge,
    dogBadge,
    photo,
    thumb: r.thumbnail,
    trace: traceOf(path),
    kind,
    blurb,
    tags,
    start,
    path,
  };
}
