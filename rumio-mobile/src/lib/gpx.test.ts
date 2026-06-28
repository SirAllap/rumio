import { describe, expect, it } from "vitest";

import {
  buildGpx,
  cumulativeDistances,
  distanceRemaining,
  haversine,
  type LatLng,
  nearestOnPath,
  nearestOnSegment,
  nextAhead,
  type TrackPoint,
} from "./gpx";

const points: TrackPoint[] = [
  { latitude: 37.31, longitude: -5.89, altitude: 50, timestamp: 1700000000000 },
  { latitude: 37.33, longitude: -5.87, altitude: 120, timestamp: 1700000600000 },
];

describe("buildGpx", () => {
  const gpx = buildGpx(points, "Test route");

  it("is a valid-looking GPX document", () => {
    expect(gpx).toContain('<gpx version="1.1"');
    expect(gpx).toContain("<trkseg>");
    expect(gpx).toContain("<name>Test route</name>");
  });

  it("includes a trackpoint per point with elevation and time", () => {
    expect(gpx).toContain('<trkpt lat="37.31" lon="-5.89">');
    expect(gpx).toContain("<ele>50.0</ele>");
    expect(gpx).toContain("<time>2023-11-14T22:13:20.000Z</time>");
  });

  it("escapes special characters in the name", () => {
    expect(buildGpx(points, "A & B")).toContain("<name>A &amp; B</name>");
  });

  it("omits ele/time when absent", () => {
    const bare = buildGpx([
      { latitude: 1, longitude: 2 },
      { latitude: 3, longitude: 4 },
    ]);
    expect(bare).not.toContain("<ele>");
    expect(bare).not.toContain("<time>");
  });
});

describe("haversine", () => {
  it("returns ~0 for identical points", () => {
    expect(haversine(points[0], points[0])).toBeCloseTo(0, 5);
  });

  it("matches a known distance within tolerance", () => {
    // ~2.7 km between the two sample points.
    const d = haversine(points[0], points[1]);
    expect(d).toBeGreaterThan(2000);
    expect(d).toBeLessThan(3500);
  });
});

// A straight ~north-south path near the equator (so 1° lng ≈ 1° lat scale).
const straight: LatLng[] = [
  { latitude: 0, longitude: 0 },
  { latitude: 0.01, longitude: 0 },
  { latitude: 0.02, longitude: 0 },
];

describe("nearestOnSegment", () => {
  it("finds the perpendicular foot on a segment", () => {
    const a = { latitude: 0, longitude: 0 };
    const b = { latitude: 0.02, longitude: 0 };
    // Point beside the midpoint — foot should be at the midpoint.
    const r = nearestOnSegment({ latitude: 0.01, longitude: 0.001 }, a, b);
    expect(r.t).toBeCloseTo(0.5, 2);
    expect(r.point.latitude).toBeCloseTo(0.01, 4);
    expect(r.distanceM).toBeGreaterThan(0);
  });

  it("clamps to the endpoints when the projection falls outside", () => {
    const a = { latitude: 0, longitude: 0 };
    const b = { latitude: 0.02, longitude: 0 };
    expect(nearestOnSegment({ latitude: -0.05, longitude: 0 }, a, b).t).toBe(0);
    expect(nearestOnSegment({ latitude: 0.5, longitude: 0 }, a, b).t).toBe(1);
  });
});

describe("nearestOnPath", () => {
  it("off-route distance equals the lateral offset", () => {
    const offset = { latitude: 0.01, longitude: 0.001 };
    const r = nearestOnPath(offset, straight);
    const expected = haversine(offset, { latitude: 0.01, longitude: 0 });
    expect(r.distanceM).toBeCloseTo(expected, 1);
  });

  it("a point on the track has ~zero distance", () => {
    const r = nearestOnPath({ latitude: 0.015, longitude: 0 }, straight);
    expect(r.distanceM).toBeLessThan(1);
  });
});

describe("cumulativeDistances", () => {
  it("last element equals the total path length", () => {
    const cum = cumulativeDistances(straight);
    const total =
      haversine(straight[0], straight[1]) + haversine(straight[1], straight[2]);
    expect(cum[0]).toBe(0);
    expect(cum[cum.length - 1]).toBeCloseTo(total, 5);
  });
});

describe("distanceRemaining", () => {
  const cum = cumulativeDistances(straight);
  const total = cum[cum.length - 1];

  it("equals the total length at the start", () => {
    const r = nearestOnPath({ latitude: 0, longitude: 0 }, straight);
    expect(distanceRemaining(straight, r, cum)).toBeCloseTo(total, 1);
  });

  it("is ~zero at the end", () => {
    const r = nearestOnPath({ latitude: 0.02, longitude: 0 }, straight);
    expect(distanceRemaining(straight, r, cum)).toBeLessThan(1);
  });
});

describe("nextAhead", () => {
  it("returns the first item at or ahead of the position", () => {
    const wps = [{ alongM: 100 }, { alongM: 500 }, { alongM: 900 }];
    expect(nextAhead(wps, 300)?.alongM).toBe(500);
    expect(nextAhead(wps, 100)?.alongM).toBe(100);
    expect(nextAhead(wps, 950)).toBeNull();
  });
});
