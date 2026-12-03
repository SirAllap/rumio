import { describe, expect, it } from "vitest";

import { summarizeGpx } from "./gpxSummary";

const gpx = `<?xml version="1.0"?><gpx><wpt lat="36.76" lon="-5.50"><name>Fuente</name></wpt>
<trk><name>Test</name><trkseg>
<trkpt lat="36.7600" lon="-5.5000"><ele>300</ele><time>2026-01-01T08:00:00Z</time></trkpt>
<trkpt lat="36.7650" lon="-5.4900"><ele>350</ele></trkpt>
<trkpt lat='36.7700' lon='-5.4800'><ele>420.5</ele></trkpt>
</trkseg></trk></gpx>`;

describe("summarizeGpx", () => {
  it("reads distance, climb, waypoints and time", () => {
    const s = summarizeGpx(gpx);
    expect(s.points).toBe(3);
    expect(s.distanceKm).toBeGreaterThan(1.9);
    expect(s.distanceKm).toBeLessThan(2.3);
    expect(s.gainM).toBe(121);
    expect(s.hasElevation).toBe(true);
    expect(s.hasTime).toBe(true);
    expect(s.waypoints).toBe(1);
    expect(s.profile[0]).toBe(0);
    expect(s.profile[s.profile.length - 1]).toBe(1);
  });
  it("handles files without altitude or with no points", () => {
    const flat = summarizeGpx('<gpx><trk><trkseg><trkpt lat="1" lon="2"/><trkpt lat="1.01" lon="2"/></trkseg></trk></gpx>');
    expect(flat.points).toBe(2);
    expect(flat.hasElevation).toBe(false);
    expect(flat.gainM).toBe(0);
    expect(summarizeGpx("not xml").points).toBe(0);
  });
});
