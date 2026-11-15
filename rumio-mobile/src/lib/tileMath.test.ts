import { describe, expect, it } from "vitest";

import { latToTileY, lonToTileX, tilesForTrack } from "./tileMath";

describe("tile maths", () => {
  it("matches known tile numbers", () => {
    // London at z10 is tile 511/340 (OSM wiki example).
    expect(lonToTileX(-0.1278, 10)).toBe(511);
    expect(latToTileY(51.5074, 10)).toBe(340);
    expect(lonToTileX(0, 1)).toBe(1);
    expect(latToTileY(0, 1)).toBe(1);
  });
  it("covers a 5 km trail with a few hundred tiles at z12-16", () => {
    const t = tilesForTrack(
      [
        { latitude: 36.7617, longitude: -5.5065 },
        { latitude: 36.7685, longitude: -5.4629 },
      ],
      12,
      16,
    );
    expect(t.length).toBeGreaterThan(20);
    expect(t.length).toBeLessThan(600);
    expect(new Set(t.map((x) => x.z))).toEqual(new Set([12, 13, 14, 15, 16]));
  });
});
