import { describe, expect, it } from "vitest";

import {
  blendedSpeed,
  climbTotals,
  recommendDirection,
  remainingMinutes,
  routeTimes,
  directionFromMotion,
  directionFromPosition,
  etaSeconds,
  isRoundTrip,
  latestDeparture,
  nearestInWindow,
  nextClimb,
  reverseProfile,
  orient,
  sunsetUtc,
  turnaround,
} from "./navigation";
import { cumulativeDistances } from "./gpx";

const line = [0, 0.005, 0.01, 0.015, 0.02].map((lng) => ({ latitude: 37, longitude: -4 + lng }));

describe("navigation", () => {
  it("detects the end the user started at", () => {
    expect(directionFromPosition(20, 5000)).toBe("fwd");
    expect(directionFromPosition(4950, 5000)).toBe("rev");
    expect(directionFromPosition(2500, 5000)).toBeNull();
  });
  it("detects direction from motion only after enough movement", () => {
    expect(directionFromMotion(1000, 1030)).toBeNull();
    expect(directionFromMotion(1000, 1100)).toBe("fwd");
    expect(directionFromMotion(1000, 900)).toBe("rev");
  });
  it("reverses a path without mutating it", () => {
    const r = orient(line, "rev");
    expect(r[0]).toEqual(line[4]);
    expect(line[0].longitude).toBe(-4);
  });
  it("finds the turnaround of an out-and-back", () => {
    const oab = [...line, ...line.slice(0, -1).reverse()];
    const cum = cumulativeDistances(oab);
    expect(isRoundTrip(oab, cum[cum.length - 1])).toBe(true);
    expect(isRoundTrip(line, cumulativeDistances(line).at(-1)!)).toBe(false);
    expect(turnaround(oab, cum)?.point).toEqual(line[4]);
  });
  it("estimates ETA and blends speed", () => {
    expect(etaSeconds(3600, 1)).toBe(3600);
    expect(etaSeconds(3600, 0.1)).toBeNull();
    expect(blendedSpeed(0, 0)).toBe(1.2);
    expect(blendedSpeed(2000, 1000)).toBeCloseTo(2, 5);
  });
  it("computes a plausible sunset", () => {
    // Córdoba, 21 June: sunset ≈ 19:45 UTC (21:45 local).
    const s = sunsetUtc(37.9, -4.8, new Date(Date.UTC(2026, 5, 21)))!;
    expect(s.getUTCHours()).toBe(19);
    // 21 December: ≈ 17:50 UTC.
    const w = sunsetUtc(37.9, -4.8, new Date(Date.UTC(2026, 11, 21)))!;
    expect(w.getUTCHours()).toBe(17);
  });
  it("keeps progress on the return leg of an out-and-back", () => {
    const oab = [...line, ...line.slice(0, -1).reverse()];
    const cum = cumulativeDistances(oab);
    // Standing on the way back (near line[2]) with the last known position past the turn.
    const p = line[2];
    const r = nearestInWindow(p, oab, cum, cum[5]);
    expect(r.index).toBeGreaterThanOrEqual(5);
    // A global search would pick the outbound leg instead.
    expect(nearestInWindow(p, oab, cum, cum[2]).index).toBeLessThanOrEqual(2);
  });
  it("finds the next sustained climb ahead", () => {
    const prof: [number, number][] = [
      [0, 100], [0.5, 105], [1, 98], [1.5, 140], [2, 180], [2.5, 175], [3, 150], [3.5, 160],
    ];
    const c = nextClimb(prof, 0.2)!;
    expect(c.gainM).toBe(82);
    expect(c.inKm).toBeCloseTo(0.8, 5);
    expect(c.lengthKm).toBeCloseTo(1, 5);
    expect(Math.round(c.gradePct)).toBe(8);
    // Past the top only a small 10 m rise remains: no climb.
    expect(nextClimb(prof, 2.6)).toBeNull();
  });
  it("reverses a profile and computes the latest departure", () => {
    expect(reverseProfile([[0, 1], [2, 5]])).toEqual([[0, 5], [2, 1]]);
    const s = new Date(Date.UTC(2026, 10, 15, 17, 0));
    expect(latestDeparture(s, 120)!.toISOString()).toBe("2026-11-15T14:45:00.000Z");
    expect(latestDeparture(null, 120)).toBeNull();
  });
  it("keeps moving forward past the turnaround of an exactly overlapping out-and-back", () => {
    const oab = [...line, ...line.slice(0, -1).reverse()];
    const cum = cumulativeDistances(oab);
    // Just past the turnaround, standing on a point shared by both legs.
    const p = { latitude: 37, longitude: -4 + 0.0175 };
    const center = cum[4] + 20;
    const r = nearestInWindow(p, oab, cum, center);
    expect(r.index).toBeGreaterThanOrEqual(4);
  });
  it("estimates the Majaceite like the guides (1h35 walking one way, plus stops)", () => {
    const { movingMin, totalMin } = routeTimes(4.84, 186, 60, "normal");
    expect(movingMin).toBeGreaterThan(85);
    expect(movingMin).toBeLessThan(100);
    expect(totalMin).toBeGreaterThan(120);
    expect(totalMin).toBeLessThan(140);
    expect(routeTimes(4.84, 186, 60, "relaxed").totalMin).toBeGreaterThan(totalMin);
  });
  it("sums climb and descent ahead with a noise filter", () => {
    const p: [number, number][] = [[0, 100], [1, 101], [2, 150], [3, 120], [4, 122], [5, 180]];
    expect(climbTotals(p)).toEqual({ upM: 110, downM: 30 });
    expect(climbTotals(p, 3)).toEqual({ upM: 60, downM: 0 });
  });
  it("adapts the remaining time to the real pace", () => {
    // Before 1 km: plan with breaks.
    expect(remainingMinutes(60, 10, 30, 0.5)).toBeCloseTo(84, 5);
    // Going twice as slow as planned over 3 km: remaining doubles.
    expect(remainingMinutes(60, 30, 60, 3)).toBeCloseTo(120, 5);
  });
  it("recommends climbing on the way out, or the easier way for one-way walks", () => {
    const up: [number, number][] = [[0, 280], [1, 320], [2, 380], [3, 440], [4, 460]];
    expect(recommendDirection(up, true)?.dir).toBe("fwd");
    expect(recommendDirection(up, false)?.dir).toBe("rev");
    expect(recommendDirection([[0, 100], [1, 110], [2, 100]], true)).toBeNull();
  });
});
