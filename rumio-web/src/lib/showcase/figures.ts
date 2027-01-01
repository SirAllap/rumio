/**
 * Route figures for the public showcase pages.
 *
 * One rule everywhere: distances and climbs are shown for how the route is
 * normally walked (linear routes that are walked back are doubled), and times
 * include the stops: 4.2 km/h plus 1 h per 500 m up, and 40 % on top. Same model
 * as the app and the API (rumio-api/core/times.py).
 */
import { HOW } from "./editorial";

export type Profile = [number, number][]; // [[km, metres], ...]

export interface FigureInput {
  id: number;
  route_type: string;
  distance_km: number;
  elevation_profile?: Profile | null;
  duration_min?: number;
  elevation_gain_m?: number;
}

/** The API's own profiles (200 points at most) come smoothed; a raw GPS track doesn't. */
const windowFor = (profile: Profile) => (profile.length <= 200 ? 1 : 6);

/** Climb of a profile: [metres up, metres down], or null if too short. */
export function climb(profile: Profile | null | undefined, k = profile ? windowFor(profile) : 1): [number, number] | null {
  if (!profile || profile.length < 10) return null;
  const ys = profile.map((p) => p[1]);
  const sm = ys.map((_, i) => {
    const win = ys.slice(Math.max(0, i - k), i + k + 1);
    return win.reduce((a, b) => a + b, 0) / win.length;
  });
  let up = 0;
  let down = 0;
  for (let i = 1; i < sm.length; i++) {
    const d = sm[i] - sm[i - 1];
    if (d > 0) up += d;
    else down -= d;
  }
  return [Math.round(up), Math.round(down)];
}

/** Smoothed elevation series (same window as climb) for drawing the profile. */
export function smooth(profile: Profile, k = windowFor(profile)): Profile {
  const ys = profile.map((p) => p[1]);
  return profile.map((p, i) => {
    const win = ys.slice(Math.max(0, i - k), i + k + 1);
    return [p[0], win.reduce((a, b) => a + b, 0) / win.length];
  });
}

/** "2 h 55", "3 h", "40 min" — rounded to 5 minutes. */
export function hm(hours: number): string {
  const total = Math.round((hours * 60) / 5) * 5;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return `${h} h ${String(m).padStart(2, "0")}`;
  if (h) return `${h} h`;
  return `${m} min`;
}

export function walkHours(km: number, up: number): number {
  return (km / 4.2 + up / 500) * 1.4;
}

/** "5,1 km" under 10 km, "21 km" above. */
export function km(x: number): string {
  return x < 10 ? `${x.toFixed(1).replace(".", ",")} km` : `${Math.round(x)} km`;
}

/** Always one decimal: "10,2 km". */
export function km1(x: number): string {
  return `${x.toFixed(1).replace(".", ",")} km`;
}

export type WalkMode = "iv" | "ida" | "unknown" | "loop";

export interface Figures {
  /** How the route is walked. */
  mode: WalkMode;
  /** Distance as walked (doubled for out-and-back linear routes). */
  distanceKm: number;
  /** Label for the distance, e.g. "10,2 km ida y vuelta". */
  distanceLabel: string;
  /** Metres climbed as walked, 0 when unknown. */
  up: number;
  /** Total time label, stops included. */
  time: string;
  /** The same, in hours. */
  hours: number;
  /** True when there is no measured profile: figures are estimates. */
  estimated: boolean;
}

const TAG: Record<WalkMode, string> = {
  iv: "ida y vuelta",
  ida: "solo ida",
  unknown: "por sentido",
  loop: "circular",
};

export function walkMode(r: FigureInput): { mode: WalkMode; dir: "up" | "down" } {
  if (r.route_type === "loop") return { mode: "loop", dir: "up" };
  const how = HOW[r.id];
  if (r.route_type === "point_to_point") {
    if (how) return { mode: how.mode, dir: how.dir ?? "up" };
    return { mode: "unknown", dir: "up" };
  }
  // out_and_back routes already store the full there-and-back distance.
  return { mode: "iv", dir: "up" };
}

export function figures(r: FigureInput): Figures {
  const c = climb(r.elevation_profile);
  const { mode, dir } = walkMode(r);
  const linear = r.route_type === "point_to_point";
  const double = linear && mode === "iv";
  const distanceKm = r.distance_km * (double ? 2 : 1);
  let up = 0;
  if (c) {
    if (double) up = c[0] + c[1];
    else if (mode === "ida") up = dir === "up" ? c[0] : c[1];
    // The stored climb, the one the app shows (one way: in its harder direction).
    else up = Math.round(r.elevation_gain_m || c[0]);
  }
  // The app shows the API's minutes: use the same ones unless they're for another
  // way of walking it.
  const own = walkHours(distanceKm, up);
  const api = (r.duration_min ?? 0) / 60;
  const hours = Math.abs(api - own) <= own * 0.1 ? api : own;
  const tag = linear || mode === "loop" ? TAG[mode] : TAG.iv;
  return {
    mode,
    distanceKm,
    distanceLabel: `${km1(distanceKm)} ${tag}`,
    up,
    time: hm(hours),
    hours,
    estimated: !c,
  };
}

const SMALL = new Set(["de", "del", "la", "las", "los", "el", "y", "a"]);

/** Splits a signposted code ("SL-A 118") off the title and fixes ALL-CAPS titles. */
export function cleanTitle(t: string): { title: string; code: string } {
  let code = "";
  let title = t.trim();
  const m = title.match(/^((?:SL|PR|GR)-?[A-Z]*\s?\d+)\s+(.*)$/) ?? title.match(/^\[([^\]]{1,24})\]\s*(.+)$/);
  if (m) {
    code = m[1];
    title = m[2];
  }
  if (title === title.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(title)) {
    title = title
      .toLowerCase()
      .split(/\s+/)
      .map((w, i) => (i && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(" ");
  }
  return { title, code };
}

/** Straight-line distance in km between two [lng, lat] points. */
export function distanceKm(a: [number, number], b: [number, number]): number {
  const kx = 111 * Math.cos((a[1] * Math.PI) / 180);
  return Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * 111);
}
