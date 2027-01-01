import { formatDuration, routeMinutes } from "./format";
import { tx } from "./i18n";
import type { RouteListItem } from "./types";
import { type DayForecast, weatherScore } from "./weekend";

/**
 * "Where do we go on Saturday?": score routes for one day from what matters
 * when you choose — the weather there, the drive, whether the dogs can go —
 * and say why in a few words. Pure functions; Home feeds them.
 */

export type Want = "water" | "shade" | "short" | "long" | "easy";

export const WANTS: { key: Want; icon: string; label: () => string }[] = [
  { key: "water", icon: "water-outline", label: () => tx("River or water", "Río o agua") },
  { key: "shade", icon: "leaf-outline", label: () => tx("Shade", "Con sombra") },
  { key: "short", icon: "timer-outline", label: () => tx("Short", "Corta") },
  { key: "long", icon: "trail-sign-outline", label: () => tx("Long", "Larga") },
  { key: "easy", icon: "happy-outline", label: () => tx("Easy", "Fácil") },
];

const FOOT = ["hiking", "walking", "trail_running"];
const WATER_NAME = /\b(r[ií]o|arroyo|cascadas?|chorreras?|garganta|nacimiento|molinos?|ribera|pasarelas|fuentes?|laguna|embalse|playa|agua)\b/i;
const SHADE_NAME = /\b(bosque|pinsapar|pinar|alcornocal|casta[nñ]ar|hayedo|canuto)\b/i;

export const isOnFoot = (r: Pick<RouteListItem, "activity_type">) => FOOT.includes(r.activity_type);

/** Imported map data has names like "nax" or "A-7 T2": not something to suggest. */
export function hasRealName(title: string): boolean {
  const t = title.trim();
  if (t.length < 5 || t === t.toLowerCase()) return false;
  return /[A-Za-zÁÉÍÓÚÑáéíóúñ]{4,}/.test(t);
}

export const hasWater = (r: RouteListItem) =>
  r.dogs?.water === true || r.tags.some((t) => ["river", "waterfall", "lake", "swimming"].includes(t)) || WATER_NAME.test(r.title);

export const hasShade = (r: RouteListItem) =>
  r.dogs?.shade === true || r.tags.includes("forest") || SHADE_NAME.test(r.title);

export function matchesWants(r: RouteListItem, wants: Want[]): boolean {
  const min = routeMinutes(r);
  return wants.every((w) =>
    w === "water"
      ? hasWater(r)
      : w === "shade"
        ? hasShade(r)
        : w === "short"
          ? min <= 150
          : w === "long"
            ? min >= 210
            : r.difficulty === "easy",
  );
}

export interface PickInput {
  route: RouteListItem;
  /** One-way driving minutes, when your position is known. */
  driveMin: number | null;
  /** The trailhead's forecast that day, when there is one. */
  day?: DayForecast | null;
  /** You made it, imported it or saved it, and haven't done it yet. */
  yours?: boolean;
  done?: boolean;
}

export interface Reason {
  icon: string;
  text: string;
  tone: "good" | "plain" | "warn";
}

export interface DayPick extends PickInput {
  score: number;
  reasons: Reason[];
}

/** Can it be suggested at all? */
export function eligible(p: PickInput, o: { dogs: number; maxDriveMin: number }): boolean {
  const r = p.route;
  if (!isOnFoot(r) || !hasRealName(r.title) || p.done) return false;
  if (o.dogs > 0 && r.dogs?.banned) return false;
  const walk = routeMinutes(r);
  if (walk < 40 || walk > 9 * 60) return false;
  return p.driveMin == null || p.driveMin <= o.maxDriveMin;
}

/** The short text of the emblematic ones says when a permit is needed. */
const needsPermit = (r: RouteListItem) => /\b(permiso|autorizaci[oó]n|entrada)\b/i.test(r.featured_blurb ?? "");

/** Everything but the weather: used to choose which forecasts to ask for. */
export function baseScore(p: PickInput, o: { dogs: number; maxDriveMin: number }): number {
  const r = p.route;
  const walk = routeMinutes(r);
  let s = 0;
  // The drive has to pay off: full marks up to half the walking time.
  if (p.driveMin != null) {
    const ratio = p.driveMin / Math.max(walk, 30);
    s += 20 - Math.min(20, Math.max(0, ratio - 0.5) * 20) + 10 * (1 - p.driveMin / Math.max(o.maxDriveMin, 1));
  } else s += 15;
  // Nobody asks for a seven-hour march without saying so.
  if (walk > 5 * 60) s -= 15;
  // No altitude: its time is optimistic and you can't tell how hard it is.
  if (!(r.elevation_gain_m > 0)) s -= 4;
  if (needsPermit(r)) s -= 8;
  if (p.yours) s += 8;
  if (r.featured_rank != null) s += 10;
  s += ((r.rating_avg ?? 3.5) / 5) * 8;
  // A river is the last thing you want on a day of heavy rain.
  if (hasWater(r) && (p.day?.rainProb ?? 0) < 55) s += 6;
  if (hasShade(r)) s += 3;
  if (o.dogs > 0) {
    if (r.dogs?.water) s += 4;
    s -= Math.min(18, (r.dogs?.blockers ?? 0) * 6);
  }
  return s;
}

const n1 = (n: number) => String(Math.round(n));

export function weatherLine(d: DayForecast): Reason {
  const t = `${n1(d.tMax)}°`;
  if ([95, 96, 99].includes(d.code)) return { icon: "thunderstorm-outline", text: tx(`Storms, ${t}`, `Tormentas, ${t}`), tone: "warn" };
  if (d.rainProb >= 55) return { icon: "rainy-outline", text: tx(`Rain ${d.rainProb}%, ${t}`, `Lluvia ${d.rainProb} %, ${t}`), tone: "warn" };
  if (d.tMax >= 32) return { icon: "flame-outline", text: tx(`Very hot, ${t}`, `Mucho calor, ${t}`), tone: "warn" };
  if (d.windMax >= 45) return { icon: "flag-outline", text: tx(`Strong wind, ${t}`, `Viento fuerte, ${t}`), tone: "warn" };
  if (d.rainProb >= 30) return { icon: "partly-sunny-outline", text: tx(`Maybe a shower, ${t}`, `Quizá un chubasco, ${t}`), tone: "plain" };
  if (d.code <= 1) return { icon: "sunny-outline", text: tx(`Sunny, ${t}`, `Sol, ${t}`), tone: "good" };
  return { icon: "partly-sunny-outline", text: tx(`Dry, ${t}`, `Sin lluvia, ${t}`), tone: "good" };
}

function reasonsFor(p: PickInput, dogs: number): Reason[] {
  const r = p.route;
  const out: Reason[] = [];
  if (p.day) out.push(weatherLine(p.day));
  if (p.driveMin != null) out.push({ icon: "car-outline", text: formatDuration(p.driveMin), tone: "plain" });
  if (needsPermit(r)) out.push({ icon: "document-text-outline", text: tx("Needs a permit", "Pide permiso"), tone: "warn" });
  if (hasWater(r)) out.push({ icon: "water-outline", text: tx("River or water", "Río o agua"), tone: "good" });
  if (hasShade(r)) out.push({ icon: "leaf-outline", text: tx("Shade", "Con sombra"), tone: "good" });
  const lift = dogs > 0 ? (r.dogs?.blockers ?? 0) : 0;
  if (lift > 0)
    out.push({
      icon: "paw-outline",
      text: lift === 1 ? tx("Carry the dogs at 1 spot", "Coger a los perros en 1 sitio") : tx(`Carry the dogs at ${lift} spots`, `Coger a los perros en ${lift} sitios`),
      tone: "warn",
    });
  return out;
}

/** Best first. Without a forecast, the usual one that day: not knowing mustn't beat knowing it rains. */
export function rankForDay(list: PickInput[], o: { dogs: number; maxDriveMin: number }): DayPick[] {
  const known = list.flatMap((p) => (p.day ? [p.day] : [])).sort((a, b) => weatherScore(a) - weatherScore(b));
  const usual: DayForecast | undefined = known[Math.floor(known.length / 2)];
  return list
    .filter((p) => eligible(p, o))
    .map((p) => ({
      ...p,
      score: baseScore({ ...p, day: p.day ?? usual }, o) + (p.day || usual ? weatherScore((p.day ?? usual)!) : 60) * 0.5,
      reasons: reasonsFor(p, o.dogs),
    }))
    .sort((a, b) => b.score - a.score || a.route.id - b.route.id);
}

/** Same walk twice (an import and OpenStreetMap's)? Keep the first. */
export function dedupe<T extends { route: RouteListItem }>(list: T[]): T[] {
  const kept: T[] = [];
  for (const p of list) {
    const a = p.route.start_point?.coordinates;
    const twin = kept.some((k) => {
      if (k.route.id === p.route.id) return true;
      const b = k.route.start_point?.coordinates;
      if (!a || !b) return false;
      const near = Math.abs(a[0] - b[0]) < 0.006 && Math.abs(a[1] - b[1]) < 0.006;
      const ratio = p.route.distance_km / (k.route.distance_km || 1);
      return near && ratio > 0.85 && ratio < 1.18;
    });
    if (!twin) kept.push(p);
  }
  return kept;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromIso = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

/** The days you can choose from, today first. */
export function nextDays(now: Date, n = 7): string[] {
  return Array.from({ length: n }, (_, i) => isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)));
}

/** Day to open with: today on a weekend morning, otherwise the next weekend day. */
export function defaultDay(now: Date): string {
  const days = nextDays(now, 7);
  const start = now.getHours() >= 11 ? 1 : 0;
  return days.slice(start).find((d) => [0, 6].includes(fromIso(d).getDay())) ?? days[start];
}

export function dayName(iso: string, now: Date, style: "short" | "long" = "long"): string {
  const today = isoDay(now);
  const tomorrow = nextDays(now, 2)[1];
  if (iso === today) return tx("Today", "Hoy");
  if (iso === tomorrow && style === "long") return tx("Tomorrow", "Mañana");
  const t = fromIso(iso).toLocaleDateString(tx("en-GB", "es-ES"), { weekday: style }).replace(".", "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** In a sentence: "hoy", "mañana", "el sábado 3". */
export function dayPhrase(iso: string, now: Date): string {
  const n = dayName(iso, now).toLowerCase();
  const num = Number(iso.slice(8));
  return [isoDay(now), nextDays(now, 2)[1]].includes(iso) ? n : tx(`${n} ${num}`, `el ${n} ${num}`);
}
