/**
 * Plan of the day for a route: when you start, where to stop for a snack or
 * for lunch (with a view, water or a picnic spot), with margins, when you'll
 * finish, and what that means (sunset, too late for lunch in a restaurant).
 * Pure functions; the screen adds the weather, the drive and the places.
 */

import type { Pace } from "./navigation";
import { movingMinutes, sunsetUtc } from "./navigation";
import type { PoiKind, TrailPoi } from "./trailPois";

/** Minutes per kind of stop. */
export const SNACK_MIN = 15;
export const LUNCH_MIN = 45;
/** Lunch on the trail if you're walking at this local time… */
const LUNCH_TARGET = 14 * 60;
/** …within this window of it. */
const LUNCH_WINDOW = 60;
/** Restaurants: last orders for lunch (Spain), and when it's already tight. */
const KITCHEN_CLOSES = 16 * 60;
const KITCHEN_TIGHT = 15 * 60;

export interface PlanStop {
  kind: "snack" | "lunch";
  /** Minutes walking from the start when you get there. */
  atWalkMin: number;
  /** Km from the start (on the way back, counted from the start too). */
  km: number;
  minutes: number;
  /** What's there, if OSM knows a good spot nearby. */
  poi?: TrailPoi;
  /** On the way back of an out-and-back. */
  returning: boolean;
}

export type PlanNoteKind = "sunset" | "lunchLate" | "lunchTight" | "lunchOnTrail" | "afternoon" | "dark";

export interface PlanNote {
  kind: PlanNoteKind;
  level: "info" | "warn" | "danger";
  es: string;
  en: string;
}

export interface DayPlan {
  start: Date;
  walkMin: number;
  stops: PlanStop[];
  stopMin: number;
  end: Date;
  sunset: Date | null;
  notes: PlanNote[];
  /** Start at this time instead to eat in a restaurant at 14:30 (if it helps). */
  startForLunch?: Date;
}

/** Local minutes of the day in Spain-like time (the phone's time zone). */
export const dayMinutes = (d: Date) => d.getHours() * 60 + d.getMinutes();
export const clock = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;

/**
 * Minutes walking (no stops) to each profile point, at your pace, scaled so the
 * total matches `totalWalkMin`. Profile: [km, metres] pairs.
 */
export function walkClock(profile: [number, number][], totalWalkMin: number, pace: Pace = "normal"): number[] {
  if (profile.length < 2) return profile.map(() => 0);
  const raw = [0];
  for (let i = 1; i < profile.length; i++) {
    const dKm = Math.max(0, profile[i][0] - profile[i - 1][0]);
    const dEle = profile[i][1] - profile[i - 1][1];
    raw.push(raw[i - 1] + movingMinutes(dKm, Math.max(0, dEle), pace));
  }
  const total = raw[raw.length - 1] || 1;
  return raw.map((m) => (m / total) * totalWalkMin);
}

/** Km reached after `min` minutes walking (interpolated on the clock). */
export function kmAt(profile: [number, number][], clockMin: number[], min: number): number {
  if (!profile.length) return 0;
  if (min <= 0) return profile[0][0];
  for (let i = 1; i < profile.length; i++) {
    if (clockMin[i] >= min) {
      const span = clockMin[i] - clockMin[i - 1] || 1;
      const t = (min - clockMin[i - 1]) / span;
      return profile[i - 1][0] + (profile[i][0] - profile[i - 1][0]) * t;
    }
  }
  return profile[profile.length - 1][0];
}

/** Minutes walking to reach `km` on the clock. */
export function minAt(profile: [number, number][], clockMin: number[], km: number): number {
  for (let i = 1; i < profile.length; i++) {
    if (profile[i][0] >= km) {
      const span = profile[i][0] - profile[i - 1][0] || 1;
      const t = (km - profile[i - 1][0]) / span;
      return clockMin[i - 1] + (clockMin[i] - clockMin[i - 1]) * t;
    }
  }
  return clockMin[clockMin.length - 1] ?? 0;
}

const STOP_VALUE: Record<PoiKind, number> = {
  picnic: 3,
  viewpoint: 3,
  waterfall: 3,
  shelter: 2,
  peak: 2.2,
  water: 1.6,
};

export interface PlanInput {
  start: Date;
  /** Track profile [km, m] of one way. */
  profile: [number, number][];
  /** Minutes for one way, stops included: the time shown everywhere else. */
  oneWayMin: number;
  /** Walk it back the same way (linear route). */
  outAndBack: boolean;
  pois: TrailPoi[];
  /** Where the route starts (for the sunset). */
  lat: number;
  lng: number;
  pace?: Pace;
}

/**
 * Pick a spot for a stop around `targetMin` walking minutes: the best-valued
 * POI within ±`spread` minutes, nearer the target and the path wins.
 */
function pickSpot(
  targetMin: number,
  spread: number,
  pois: TrailPoi[],
  minOf: (p: TrailPoi) => number[],
  lunch: boolean,
): { poi?: TrailPoi; atMin: number } {
  let best: { poi: TrailPoi; atMin: number; v: number } | null = null;
  for (const p of pois) {
    if (p.offM > 200) continue;
    for (const m of minOf(p)) {
      const dt = Math.abs(m - targetMin);
      if (dt > spread) continue;
      let v = STOP_VALUE[p.kind] - (dt / spread) * 1.5 - p.offM / 200;
      if (p.name) v += 0.3;
      if (lunch && p.kind === "water" && p.potable) v += 0.5; // fill the bottles
      if (!best || v > best.v) best = { poi: p, atMin: m, v };
    }
  }
  return best ? { poi: best.poi, atMin: best.atMin } : { atMin: targetMin };
}

export function buildDayPlan(o: PlanInput): DayPlan {
  const total = Math.max(1, o.oneWayMin) * (o.outAndBack ? 2 : 1);
  // The stops come out of the route's total time, never on top of it.
  let plan = planWalk(o, total);
  for (let i = 0; i < 3 && plan.walkMin + plan.stopMin !== total; i++) plan = planWalk(o, total - plan.stopMin);
  if (plan.walkMin + plan.stopMin !== total) plan.walkMin = total - plan.stopMin;
  return finishPlan(o, plan);
}

/** Where to stop if you walk for `walkMin`. */
function planWalk(o: PlanInput, walkMin: number): { walkMin: number; stops: PlanStop[]; stopMin: number } {
  const pace = o.pace ?? "normal";
  const oneWay = o.outAndBack ? walkMin / 2 : walkMin;
  const clockMin = walkClock(o.profile, oneWay, pace);
  const kmOf = (m: number) =>
    o.outAndBack && m > oneWay ? kmAt(o.profile, clockMin, 2 * oneWay - m) : kmAt(o.profile, clockMin, m);
  const minOf = (p: TrailPoi) => {
    const m = minAt(o.profile, clockMin, p.alongM / 1000);
    return o.outAndBack ? [m, 2 * oneWay - m] : [m];
  };
  const startMin = dayMinutes(o.start);
  const stops: PlanStop[] = [];

  // Lunch on the trail when you're walking around 14:00 and wouldn't finish
  // before 14:45 (then you'd rather eat at a restaurant).
  const lunchAt = LUNCH_TARGET - startMin; // walking minutes at 14:00 (ignoring snacks before)
  const finishNoStops = startMin + walkMin;
  if (lunchAt > 45 && lunchAt < walkMin - 20 && finishNoStops > 14 * 60 + 45) {
    // On an out-and-back, the far end is the classic spot if it's near lunch time.
    const target = o.outAndBack && Math.abs(oneWay - lunchAt) <= LUNCH_WINDOW ? oneWay : lunchAt;
    const spot = pickSpot(target, LUNCH_WINDOW, o.pois, minOf, true);
    stops.push({
      kind: "lunch",
      atWalkMin: Math.round(spot.atMin),
      km: round1(kmOf(spot.atMin)),
      minutes: LUNCH_MIN,
      poi: spot.poi,
      returning: o.outAndBack && spot.atMin > oneWay,
    });
  }

  // Snacks: about every 2 hours of walking, not too close to lunch or the ends.
  const snacks = walkMin >= 240 ? [walkMin / 3, (2 * walkMin) / 3] : walkMin >= 100 ? [walkMin / 2] : [];
  for (const t of snacks) {
    const lunch = stops.find((s) => s.kind === "lunch");
    if (lunch && Math.abs(lunch.atWalkMin - t) < 75) continue;
    const spot = pickSpot(t, Math.max(20, walkMin * 0.15), o.pois, minOf, false);
    if (spot.atMin < 40 || walkMin - spot.atMin < 30) continue;
    stops.push({
      kind: "snack",
      atWalkMin: Math.round(spot.atMin),
      km: round1(kmOf(spot.atMin)),
      minutes: SNACK_MIN,
      poi: spot.poi,
      returning: o.outAndBack && spot.atMin > oneWay,
    });
  }
  stops.sort((a, b) => a.atWalkMin - b.atWalkMin);
  return { walkMin, stops, stopMin: stops.reduce((n, s) => n + s.minutes, 0) };
}

/** When it ends, and what that means: daylight and lunch. */
function finishPlan(o: PlanInput, { walkMin, stops, stopMin }: { walkMin: number; stops: PlanStop[]; stopMin: number }): DayPlan {
  const startMin = dayMinutes(o.start);
  const end = new Date(o.start.getTime() + (walkMin + stopMin) * 60_000);
  const sunset = sunsetUtc(o.lat, o.lng, o.start);
  const notes: PlanNote[] = [];
  const endMin = dayMinutes(end) + (end.getDate() !== o.start.getDate() ? 24 * 60 : 0);

  if (sunset) {
    const left = (sunset.getTime() - end.getTime()) / 60_000;
    if (left < 0) {
      notes.push({
        kind: "dark",
        level: "danger",
        es: `Terminarías de noche (anochece a las ${clock(sunset)}). Sal antes o acorta.`,
        en: `You'd finish after dark (sunset ${clock(sunset)}). Start earlier or shorten it.`,
      });
    } else if (left < 45) {
      notes.push({
        kind: "sunset",
        level: "warn",
        es: `Vas justo de luz: anochece a las ${clock(sunset)}. Lleva frontal.`,
        en: `Little daylight left: sunset at ${clock(sunset)}. Bring a headlamp.`,
      });
    }
  }

  const lunchOnTrail = stops.some((s) => s.kind === "lunch");
  let startForLunch: Date | undefined;
  if (lunchOnTrail) {
    notes.push({
      kind: "lunchOnTrail",
      level: "info",
      es: "A la hora de comer estás andando: lleva comida para la parada.",
      en: "You'll be walking at lunch time: bring food for the stop.",
    });
  } else if (endMin >= KITCHEN_CLOSES && endMin < 20 * 60 && startMin < 14 * 60) {
    // Finishing after kitchens close, having skipped lunch.
    const earlier = new Date(o.start.getTime() - (endMin - (14 * 60 + 30)) * 60_000);
    if (dayMinutes(earlier) >= 7 * 60 && earlier.getDate() === o.start.getDate()) startForLunch = earlier;
    notes.push({
      kind: "lunchLate",
      level: "warn",
      es: `Terminas a las ${clock(end)}: muchas cocinas ya habrán cerrado. Lleva comida${startForLunch ? ` o sal a las ${clock(startForLunch)} para comer a las 14:30` : ""}; al acabar habrá tabernas y cafés.`,
      en: `You finish at ${clock(end)}: most kitchens will have closed. Bring food${startForLunch ? ` or start at ${clock(startForLunch)} to eat at 14:30` : ""}; afterwards there'll be taverns and cafés.`,
    });
  } else if (endMin >= KITCHEN_TIGHT && endMin < KITCHEN_CLOSES) {
    notes.push({
      kind: "lunchTight",
      level: "warn",
      es: `Terminas a las ${clock(end)}: vas justo para comer. Reserva o llama antes de ir.`,
      en: `You finish at ${clock(end)}: tight for lunch. Book or call before going.`,
    });
  } else if (endMin >= KITCHEN_CLOSES && endMin < 20 * 60) {
    notes.push({
      kind: "afternoon",
      level: "info",
      es: `Terminas a las ${clock(end)}: hora de tabernas, cafés y dulces; las cenas, desde las 20:00.`,
      en: `You finish at ${clock(end)}: time for taverns, cafés and sweets; dinner from 20:00.`,
    });
  }
  return { start: o.start, walkMin: Math.round(walkMin), stops, stopMin, end, sunset, notes, startForLunch };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
