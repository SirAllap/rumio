import { describe, expect, it } from "vitest";

import { buildGpx, haversine, type TrackPoint } from "./gpx";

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
