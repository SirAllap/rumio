import { describe, expect, it } from "vitest";

import { placeFromHit } from "./geocode";

describe("placeFromHit", () => {
  it("builds a lng/lat-ordered bbox from Nominatim's [S,N,W,E]", () => {
    const p = placeFromHit({
      name: "Andalucía",
      boundingbox: ["35.9", "38.7", "-7.5", "-1.6"],
    });
    expect(p).toEqual({ label: "Andalucía", bbox: "-7.5,35.9,-1.6,38.7" });
  });

  it("falls back to the first part of display_name", () => {
    const p = placeFromHit({
      display_name: "Madrid, Comunidad de Madrid, España",
      boundingbox: ["40.3", "40.6", "-3.9", "-3.5"],
    });
    expect(p?.label).toBe("Madrid");
  });

  it("returns null without a usable bounding box", () => {
    expect(placeFromHit(undefined)).toBeNull();
    expect(placeFromHit({ name: "x" })).toBeNull();
    expect(placeFromHit({ boundingbox: ["a", "b", "c", "d"] })).toBeNull();
  });
});
