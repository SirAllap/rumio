import { describe, expect, it } from "vitest";

import {
  blendedSpeed,
  directionFromMotion,
  directionFromPosition,
  etaSeconds,
  isRoundTrip,
  nearestInWindow,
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
});
