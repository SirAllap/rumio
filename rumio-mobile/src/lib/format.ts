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
