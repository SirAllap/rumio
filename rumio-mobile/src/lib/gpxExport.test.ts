import { describe, expect, it } from "vitest";

import { buildRichGpx, safeFileName } from "./gpxExport";
import { summarizeGpx } from "./gpxSummary";

describe("buildRichGpx", () => {
  it("writes a valid GPX with track, times, altitude and waypoints that our own reader understands", () => {
    const gpx = buildRichGpx({
      name: "Río & Molino <test>",
      desc: "Ida y vuelta",
      track: [
        { latitude: 36.76, longitude: -5.5, ele: 280, t: Date.UTC(2026, 10, 15, 10, 0) },
        { latitude: 36.765, longitude: -5.49, ele: 300.5, t: Date.UTC(2026, 10, 15, 10, 15) },
        { latitude: 36.77, longitude: -5.48, ele: null },
      ],
      waypoints: [
        { latitude: 36.765, longitude: -5.49, name: "Fuente", sym: "Water", desc: "Agua potable" },
        { latitude: 36.77, longitude: -5.48, name: "Foto km 1.2", sym: "Photo", t: Date.UTC(2026, 10, 15, 10, 20) },
      ],
    });
    expect(gpx).toContain("Río &amp; Molino &lt;test&gt;");
    expect(gpx).toContain("<time>2026-11-15T10:00:00Z</time>");
    expect(gpx).toContain("<sym>Water</sym>");
    const s = summarizeGpx(gpx);
    expect(s.points).toBe(3);
    expect(s.waypoints).toBe(2);
    expect(s.hasTime).toBe(true);
    expect(s.hasElevation).toBe(true);
  });
  it("makes safe file names", () => {
    expect(safeFileName("Sendero del río Majaceite (El Bosque – Benamahoma)")).toBe(
      "sendero-del-rio-majaceite-el-bosque-benamahoma",
    );
    expect(safeFileName("///")).toBe("ruta");
  });
});
