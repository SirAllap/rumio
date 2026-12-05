/**
 * The end-of-walk numbers (the "hito" card): steps, pace, climb and altitude.
 *
 * Steps come from the phone's step counter when it has one. If the counter
 * missed part of the walk (no sensor, permission refused, or the app was
 * closed for a while), they're estimated from the distance and marked "aprox.".
 */

/** Average walking stride on trails (m). Shorter than on pavement. */
export const STRIDE_M = 0.7;

export function estimateSteps(walkedM: number): number {
  return Math.max(0, Math.round(walkedM / STRIDE_M));
}

/**
 * The counted steps when they look complete, else the estimate. A counter that
 * saw less than 60 % of the steps the distance implies has missed part of the walk.
 */
export function bestSteps(counted: number | null, walkedM: number): { steps: number; approx: boolean } {
  const est = estimateSteps(walkedM);
  if (counted != null && counted > 0 && (walkedM < 200 || counted >= est * 0.6)) {
    return { steps: Math.round(counted), approx: false };
  }
  return { steps: est, approx: true };
}

/** Minutes per km as "12:30 min/km" (pace on the moving time). */
export function paceText(walkedM: number, movingS: number): string | null {
  if (walkedM < 100 || movingS < 60) return null;
  const secPerKm = movingS / (walkedM / 1000);
  if (!isFinite(secPerKm) || secPerKm > 3600) return null;
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, "0")}`;
}

export interface ClimbStats {
  upM: number;
  downM: number;
  maxM: number;
  minM: number;
}

/**
 * Climb and altitude range from a series of heights. GPS heights are noisy, so
 * they're smoothed and only changes over `stepM` count (a DEM profile can use 3).
 */
export function climbFromHeights(heights: number[], stepM = 3, smooth = 1): ClimbStats | null {
  const h = heights.filter((x) => Number.isFinite(x));
  if (h.length < 2) return null;
  const s =
    smooth > 1
      ? h.map((_, i) => {
          const a = Math.max(0, i - Math.floor(smooth / 2));
          const win = h.slice(a, a + smooth);
          return win.reduce((x, y) => x + y, 0) / win.length;
        })
      : h;
  let up = 0;
  let down = 0;
  let ref = s[0];
  for (const e of s.slice(1)) {
    const d = e - ref;
    if (d >= stepM) {
      up += d;
      ref = e;
    } else if (d <= -stepM) {
      down -= d;
      ref = e;
    }
  }
  return { upM: Math.round(up), downM: Math.round(down), maxM: Math.round(Math.max(...s)), minM: Math.round(Math.min(...s)) };
}

/**
 * Climb for the walk: from your own GPS heights when there are enough of them,
 * otherwise from the route's profile over the stretch you walked.
 */
export function walkClimb(
  track: { ele?: number | null }[],
  profile: [number, number][],
  walkedKm: number,
): ClimbStats | null {
  const gps = track.map((p) => p.ele).filter((e): e is number => e != null && Number.isFinite(e));
  if (gps.length >= 20) return climbFromHeights(gps, 6, 5);
  if (profile.length < 2) return null;
  const upTo = Math.max(0.05, walkedKm);
  return climbFromHeights(
    profile.filter(([km]) => km <= upTo).map(([, e]) => e),
    3,
  );
}

/** A small milestone line for the summary, or null. */
export function stepMilestone(steps: number): string | null {
  if (steps >= 20000) return "20000";
  if (steps >= 15000) return "15000";
  if (steps >= 10000) return "10000";
  return null;
}

/** 12345 → "12.345" (Spanish) / "12,345" (English). */
export function formatSteps(n: number, sep = "."): string {
  return String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}
