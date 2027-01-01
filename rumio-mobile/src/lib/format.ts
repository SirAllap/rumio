import { getLanguage } from "./i18n";
import { FT_PER_M, getUnits, KM_PER_MI } from "./units";

export function formatDuration(minutes: number): string {
  // Round the total first so e.g. 119.6 → "2 h", never "1 h 60 min".
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** Decimal comma in Spanish: "4,44 km", "3,8 km/h". */
function dec(s: string): string {
  return getLanguage() === "es" ? s.replace(".", ",") : s;
}

export function formatDistance(km: number): string {
  if (getUnits() === "imperial") {
    const mi = km / KM_PER_MI;
    return mi < 0.1 ? `${Math.round(km * 1000 * FT_PER_M)} ft` : dec(`${mi.toFixed(2)} mi`);
  }
  if (km < 1) return `${Math.round(km * 1000)} m`;
  // Fewer decimals as the number grows: "59 km", "12.4 km", "5.69 km".
  if (km >= 100) return `${Math.round(km)} km`;
  if (km >= 10) return dec(`${km.toFixed(1).replace(/\.0$/, "")} km`);
  return dec(`${km.toFixed(2)} km`);
}

/** Elevation in whole metres (or feet when the user prefers imperial). */
export function formatElevation(meters: number): string {
  return getUnits() === "imperial"
    ? `${Math.round(meters * FT_PER_M)} ft`
    : `${Math.round(meters)} m`;
}

/** Speed from km/h: "4.7 km/h" or "2.9 mph". */
export function formatSpeed(kmh: number): string {
  return getUnits() === "imperial"
    ? dec(`${(kmh / KM_PER_MI).toFixed(1)} mph`)
    : dec(`${kmh.toFixed(1)} km/h`);
}

/** Elapsed time as H:MM:SS (or M:SS under an hour) from a second count. */
export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * Month and year for "Member since June 2024". Built from a date array rather
 * than Intl so it's deterministic regardless of the device's ICU build. Returns
 * "" on an unparseable date so callers can simply skip rendering.
 */
export function formatMonthYear(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return getLanguage() === "es"
    ? `${MESES[d.getMonth()]} de ${d.getFullYear()}`
    : `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Pace as M:SS per km from distance (m) and elapsed time (s). */
export function formatPace(distanceM: number, elapsedSec: number): string {
  if (distanceM < 20 || elapsedSec < 1) return "—";
  const imperial = getUnits() === "imperial";
  const secPerUnit = (elapsedSec / (distanceM / 1000)) * (imperial ? KM_PER_MI : 1);
  const m = Math.floor(secPerUnit / 60);
  const s = Math.round(secPerUnit % 60);
  return `${m}:${String(s).padStart(2, "0")} /${imperial ? "mi" : "km"}`;
}

type Timed = { duration_min: number; distance_km: number; elevation_gain_m: number; duration_estimated?: boolean };

/** Stops, photos and rough ground, on top of the time in motion (same as the server's core/times.py). */
export const STOPS = 1.4;

/**
 * The time somebody really took, or 0 when it's an estimate. Answers saved
 * before the server said which is which have a flat 4.5 km/h, climb ignored.
 */
export function recordedMinutes(r: Omit<Timed, "elevation_gain_m">): number {
  if (r.duration_estimated) return 0;
  const flat = (r.distance_km / 4.5) * 60;
  return r.duration_min > 0 && Math.abs(r.duration_min - flat) > 1 ? r.duration_min : 0;
}

export type Pace = "relaxed" | "normal" | "fast";

/** Flat speed (km/h) and how many metres of climb cost one hour. */
export const PACES: Record<Pace, { flatKmh: number; upMph: number }> = {
  relaxed: { flatKmh: 3.5, upMph: 400 },
  normal: { flatKmh: 4.2, upMph: 500 },
  fast: { flatKmh: 5.0, upMph: 650 },
};

/** Time in motion (min) for a distance and its climb. */
export function movingMinutes(distanceKm: number, upM: number, pace: Pace = "normal"): number {
  const p = PACES[pace];
  return (distanceKm / p.flatKmh + upM / p.upMph) * 60;
}

// Kept by prefs.ts, like the units: every time shown goes at your pace.
let myPace: Pace = "normal";
export const setPaceValue = (p: Pace) => {
  myPace = p;
};

/**
 * A route's total time in minutes, stops included, at your pace: what somebody
 * took, or an estimate from distance and climb. Every screen that says how long
 * a route is gets it from here, so they all say the same.
 */
export function routeMinutes(r: Timed, pace: Pace = myPace): number {
  const normal = movingMinutes(r.distance_km, r.elevation_gain_m);
  const base = r.duration_estimated && r.duration_min > 0 ? r.duration_min : recordedMinutes(r) || normal * STOPS;
  const mine = normal > 0 ? (base * movingMinutes(r.distance_km, r.elevation_gain_m, pace)) / normal : base;
  // An estimate to the minute would be false precision (the website rounds too).
  return recordedMinutes(r) > 0 ? Math.round(mine) : Math.round(mine / 5) * 5;
}

/** Like formatDuration, with "≈" when the time is an estimate. */
export function formatRouteTime(r: Timed): string {
  const m = routeMinutes(r);
  if (m <= 0) return "—";
  return recordedMinutes(r) > 0 ? formatDuration(m) : `≈ ${formatDuration(m)}`;
}
