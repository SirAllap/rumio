/** Metric / imperial preference, shared by every formatter. Pure state. */
export type Units = "metric" | "imperial";

export const KM_PER_MI = 1.609344;
export const FT_PER_M = 3.280839895;

let current: Units = "metric";
const listeners = new Set<() => void>();

export function getUnits(): Units {
  return current;
}

export function setUnits(u: Units): void {
  if (u === current) return;
  current = u;
  listeners.forEach((l) => l());
}

export function subscribeUnits(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
