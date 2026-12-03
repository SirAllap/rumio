import { describe, expect, it } from "vitest";

import {
  ascentDescent,
  bearingDeg,
  classifyKind,
  computeActivityStats,
  routeMarkers,
  trimPoints,
} from "./activityStats";
import type { TrackPoint } from "./gpx";

// ~11.1 m per 0.0001° of latitude.
function line(n: number, stepDeg: number, startT = 0, dtS = 10, alt = 100): TrackPoint[] {
  return Array.from({ length: n }, (_, i) => ({
    latitude: 37 + i * stepDeg,
    longitude: -5,
    altitude: alt,
    timestamp: startT + i * dtS * 1000,
  }));
}

describe("ascentDescent", () => {
  it("ignores GPS jitter below the hysteresis", () => {
    expect(ascentDescent([100, 101, 100, 102, 101, 100])).toEqual({ ascent: 0, descent: 0 });
  });
  it("sums real climbs and descents", () => {
    const r = ascentDescent([100, 110, 120, 110, 100]);
    expect(r.ascent).toBe(20);
    expect(r.descent).toBe(20);
  });
  it("handles empty input", () => {
    expect(ascentDescent([])).toEqual({ ascent: 0, descent: 0 });
  });
});

describe("classifyKind", () => {
  it("marks a straight one-way track as point_to_point", () => {
    expect(classifyKind(line(60, 0.0005))).toBe("point_to_point");
  });
  it("marks a track that retraces itself as out_and_back", () => {
    const out = line(40, 0.0005);
    const back = [...out].reverse().slice(1);
    expect(classifyKind([...out, ...back])).toBe("out_and_back");
  });
  it("returns empty for too few points", () => {
    expect(classifyKind(line(2, 0.001))).toBe("");
  });
  // 3.7 km along a river: out by one bank, back by the other (~45 m apart).
  const along = (n: number, east: number, jitter = 0) =>
    Array.from({ length: n }, (_, i) => ({
      latitude: 37.65 - i * 0.0003 + (jitter ? Math.sin(i * 7) * jitter : 0),
      longitude: -6.21 + east,
    }));
  it("treats a return along the other bank as a loop, not out-and-back", () => {
    const out = along(110, 0);
    const back = along(110, 0.0005).reverse(); // ~44 m east
    expect(classifyKind([...out, ...back])).toBe("loop");
  });
  it("still sees a noisy, sparsely sampled retrace as out-and-back", () => {
    const out = along(60, 0, 0.00008); // ~9 m GPS wobble, ~33 m between points
    const back = along(60, 0.00006, 0.00008).reverse(); // ~5 m offset
    expect(classifyKind([...out, ...back])).toBe("out_and_back");
  });
  it("keeps a long out-and-back right (no huge distance tolerance)", () => {
    const out = along(400, 0);
    const back = along(400, 0.0001).reverse(); // ~9 m
    expect(classifyKind([...out, ...back])).toBe("out_and_back");
  });
  it("marks a square as a loop", () => {
    const sq = [
      ...along(40, 0),
      ...Array.from({ length: 40 }, (_, i) => ({ latitude: 37.65 - 39 * 0.0003, longitude: -6.21 + i * 0.0003 })),
      ...along(40, 39 * 0.0003).reverse(),
      ...Array.from({ length: 40 }, (_, i) => ({ latitude: 37.65, longitude: -6.21 + (39 - i) * 0.0003 })),
    ];
    expect(classifyKind(sq)).toBe("loop");
  });
});

describe("computeActivityStats", () => {
  it("returns zeros for fewer than two points", () => {
    expect(computeActivityStats(line(1, 0.001)).distanceM).toBe(0);
  });

  it("computes distance, duration, moving time and speed", () => {
    // 100 points, ~55 m apart (0.0005°), every 10 s => ~5.5 m/s.
    const s = computeActivityStats(line(100, 0.0005));
    expect(s.distanceM).toBeGreaterThan(5000);
    expect(s.durationS).toBe(990);
    expect(s.movingS).toBe(990);
    expect(s.avgSpeedKmh).toBeGreaterThan(18);
  });

  it("excludes long gaps (pauses) from moving time", () => {
    const a = line(20, 0.0005, 0, 10);
    const b = line(20, 0.0005, 1_000_000, 10).map((p, i) => ({
      ...p,
      latitude: 37.01 + i * 0.0005,
    }));
    const s = computeActivityStats([...a, ...b]);
    expect(s.movingS).toBeLessThan(s.durationS);
  });

  it("produces one split per whole kilometre", () => {
    const s = computeActivityStats(line(100, 0.0005));
    expect(s.splits.length).toBe(Math.floor(s.distanceM / 1000));
    expect(s.splits[0].km).toBe(1);
    expect(s.splits.every((x) => x.seconds > 0)).toBe(true);
  });

  it("finds the turnaround of an out-and-back", () => {
    const out = line(40, 0.0005);
    const back = [...out].reverse().slice(1);
    const s = computeActivityStats([...out, ...back]);
    expect(s.kind).toBe("out_and_back");
    expect(s.turnIndex).toBe(39);
    expect(s.turnDistanceM).toBeGreaterThan(s.distanceM / 2 - 100);
    expect(s.turnDistanceM).toBeLessThan(s.distanceM / 2 + 100);
  });

  it("builds an elevation profile and ascent/descent", () => {
    const pts = line(30, 0.0005).map((p, i) => ({
      ...p,
      altitude: 100 + (i < 15 ? i * 4 : (30 - i) * 4),
    }));
    const s = computeActivityStats(pts);
    expect(s.profile.length).toBe(30);
    expect(s.maxAltM).toBe(160);
    expect(s.ascentM).toBeGreaterThan(40);
    expect(s.descentM).toBeGreaterThan(40);
  });
});


describe("bearingDeg", () => {
  it("points north, east, south and west", () => {
    const o = { latitude: 37, longitude: -5 };
    expect(Math.round(bearingDeg(o, { latitude: 37.1, longitude: -5 }))).toBe(0);
    expect(Math.round(bearingDeg(o, { latitude: 37, longitude: -4.9 }))).toBe(90);
    expect(Math.round(bearingDeg(o, { latitude: 36.9, longitude: -5 }))).toBe(180);
    expect(Math.round(bearingDeg(o, { latitude: 37, longitude: -5.1 }))).toBe(270);
  });
});

describe("routeMarkers", () => {
  it("finds the turnaround and draws arrows only on the outbound leg", () => {
    const out = line(40, 0.0005);
    const back = [...out].reverse().slice(1);
    const m = routeMarkers([...out, ...back]);
    expect(m.kind).toBe("out_and_back");
    expect(m.turnIndex).toBe(39);
    expect(m.separateFinish).toBe(false);
    expect(m.arrows.length).toBe(5);
    // Outbound leg heads north.
    expect(m.arrows.every((a) => Math.round(a.bearing) === 0)).toBe(true);
  });

  it("keeps a separate finish for a one-way route and trusts a known kind", () => {
    const m = routeMarkers(line(60, 0.0005), "point_to_point");
    expect(m.kind).toBe("point_to_point");
    expect(m.separateFinish).toBe(true);
    expect(m.turnKm).toBeGreaterThan(2);
  });

  it("returns nothing for a track with fewer than two points", () => {
    expect(routeMarkers([{ latitude: 1, longitude: 1 }]).arrows).toEqual([]);
  });
});

describe("trimPoints", () => {
  const pts = line(101, 0.0001); // ~1.1 km long, ~11 m between points

  it("returns the same array when nothing is trimmed", () => {
    expect(trimPoints(pts, 0, 1e9)).toBe(pts);
  });

  it("drops points before the start and after the end", () => {
    const t = trimPoints(pts, 200, 800);
    expect(t.length).toBeLessThan(pts.length);
    expect(t[0].latitude).toBeGreaterThan(pts[0].latitude);
    expect(t[t.length - 1].latitude).toBeLessThan(pts[100].latitude);
  });

  it("never returns fewer than two points", () => {
    expect(trimPoints(pts, 500, 501).length).toBeGreaterThanOrEqual(2);
  });
});
