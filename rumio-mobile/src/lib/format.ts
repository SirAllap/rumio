export function formatDuration(minutes: number): string {
  // Round the total first so e.g. 119.6 → "2h 0min", never "1h 60min".
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${m}min` : `${m}min`;
}

export function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(2)} km`;
}

/** Elevation gain in whole metres. */
export function formatElevation(meters: number): string {
  return `${Math.round(meters)} m`;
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
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Pace as M:SS per km from distance (m) and elapsed time (s). */
export function formatPace(distanceM: number, elapsedSec: number): string {
  if (distanceM < 20 || elapsedSec < 1) return "—";
  const secPerKm = elapsedSec / (distanceM / 1000);
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${String(s).padStart(2, "0")} /km`;
}
