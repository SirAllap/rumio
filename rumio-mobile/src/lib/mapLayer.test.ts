import { describe, expect, it } from "vitest";

import { getMapLayer, googleMapType, parseMapLayer, setMapLayerValue } from "./mapLayer";

describe("mapLayer", () => {
  it("maps satellite to Google's hybrid (imagery + names)", () => {
    expect(googleMapType("satellite")).toBe("hybrid");
    expect(googleMapType("terrain")).toBe("terrain");
    expect(googleMapType("standard")).toBe("standard");
  });

  it("falls back to the standard map for unknown saved values", () => {
    expect(parseMapLayer("terrain")).toBe("terrain");
    expect(parseMapLayer("satellite")).toBe("satellite");
    expect(parseMapLayer("bogus")).toBe("standard");
    expect(parseMapLayer(undefined)).toBe("standard");
  });

  it("stores the current layer", () => {
    setMapLayerValue("terrain");
    expect(getMapLayer()).toBe("terrain");
    setMapLayerValue("standard");
  });
});
