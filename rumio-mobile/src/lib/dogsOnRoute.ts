/**
 * The route for the dogs: where they can drink, the longest stretch without
 * water, the bits to watch (metal grates, dark tunnels, scrambles) and the
 * rules (dog bans, leash zones, protected areas). From OSM (trailPois).
 */

import type { TrailInfo, TrailStretch } from "./trailPois";

export interface DogWater {
  /** Km of drinking spots (fountains, springs, troughs) along the way. */
  points: number[];
  /** Stretches where a river or stream runs beside the path [fromKm, toKm]. */
  river: [number, number][];
  /** Longest stretch without any water [fromKm, toKm], if worth mentioning (≥ 3 km). */
  longestDry: [number, number] | null;
}

export interface DogWatch {
  kind: "metal" | "tunnel" | "scramble";
  fromKm: number;
  toKm: number;
  name?: string;
}

export interface DogRule {
  kind: "dogNo" | "dogLeashed";
  fromKm: number;
  toKm: number;
}

export interface DogSummary {
  water: DogWater;
  watch: DogWatch[];
  rules: DogRule[];
  area?: { name: string; national: boolean; dog?: string };
  /** Nothing at all known on this route. */
  empty: boolean;
}

const km = (m: number) => Math.round(m / 100) / 10;

/** Dog-relevant view of what's along the route, for a track of `totalKm`. */
export function dogSummary(info: TrailInfo, totalKm: number): DogSummary {
  const close = info.pois.filter((p) => p.kind === "water" && p.offM <= 120);
  const points = [...new Set(close.map((p) => km(p.alongM)))].sort((a, b) => a - b);
  const river = info.stretches
    .filter((s) => s.kind === "river")
    .map((s) => [km(s.fromM), km(s.toM)] as [number, number]);

  // Water coverage: each point covers itself; river stretches cover their span.
  const wet: [number, number][] = [...points.map((k) => [k, k] as [number, number]), ...river].sort((a, b) => a[0] - b[0]);
  let longestDry: [number, number] | null = null;
  let from = 0;
  for (const [a, b] of [...wet, [totalKm, totalKm] as [number, number]]) {
    if (a - from > (longestDry ? longestDry[1] - longestDry[0] : 0)) longestDry = [from, a];
    from = Math.max(from, b);
  }
  if (longestDry && longestDry[1] - longestDry[0] < 3) longestDry = null;
  if (longestDry) longestDry = [Math.round(longestDry[0] * 10) / 10, Math.round(longestDry[1] * 10) / 10];

  const pick = <K extends TrailStretch["kind"]>(kinds: K[]) =>
    info.stretches.filter((s): s is TrailStretch & { kind: K } => (kinds as string[]).includes(s.kind));
  const watch = pick(["metal", "tunnel", "scramble"]).map((s) => ({
    kind: s.kind,
    fromKm: km(s.fromM),
    toKm: km(s.toM),
    name: s.name,
  }));
  const rules = pick(["dogNo", "dogLeashed"]).map((s) => ({ kind: s.kind, fromKm: km(s.fromM), toKm: km(s.toM) }));
  return {
    water: { points, river, longestDry },
    watch,
    rules,
    area: info.area,
    empty: !points.length && !river.length && !watch.length && !rules.length && !info.area,
  };
}
