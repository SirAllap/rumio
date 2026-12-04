import { beforeEach, describe, expect, it } from "vitest";

import { newDog } from "./dogs";
import { cumulativeDistances } from "./gpx";
import { setLanguage } from "./i18n";
import { legend, sliceTrack, trailMapLayer } from "./trailMap";
import type { TrailInfo } from "./trailPois";

beforeEach(() => setLanguage("es"));

// ~2.2 km going east, a point every ~88 m.
const track = Array.from({ length: 26 }, (_, i) => ({ latitude: 37, longitude: -5.4 + i * 0.001 }));
const info = (over: Partial<TrailInfo> = {}): TrailInfo => ({
  pois: [],
  stretches: [],
  hazards: [],
  terrain: {},
  fetchedAt: 0,
  ...over,
});
const toby = { ...newDog(1), name: "Toby" };

describe("sliceTrack", () => {
  const cum = cumulativeDistances(track);
  it("cuts the piece between two distances", () => {
    const part = sliceTrack(track, cum, 500, 900);
    expect(part.length).toBeGreaterThan(3);
    expect(part[0].longitude).toBeGreaterThan(track[5].longitude);
    expect(part[part.length - 1].longitude).toBeLessThan(track[11].longitude);
  });
  it("widens a crossing so it shows, and stays inside the track", () => {
    const part = sliceTrack(track, cum, 0, 0);
    expect(part.length).toBeGreaterThanOrEqual(2);
    expect(part[0]).toEqual(track[0]);
  });
});

describe("trailMapLayer", () => {
  it("draws water near the path, hazards on it, and coloured stretches", () => {
    const layer = trailMapLayer(
      info({
        pois: [
          { kind: "water", name: "Fuente del Moral", lat: 37, lng: -5.399, alongM: 88, offM: 10 },
          { kind: "water", lat: 37.01, lng: -5.39, alongM: 900, offM: 400 },
          { kind: "water", lat: 37, lng: -5.39, alongM: 880, offM: 30, potable: false },
          { kind: "viewpoint", lat: 37, lng: -5.39, alongM: 880, offM: 5 },
        ],
        hazards: [
          { kind: "cattleGrid", lat: 37, lng: -5.395, alongM: 440, offM: 5 },
          { kind: "stile", lat: 37.002, lng: -5.395, alongM: 440, offM: 90 },
        ],
        stretches: [
          { kind: "river", name: "Río Majaceite", fromM: 200, toM: 800 },
          { kind: "cliff", fromM: 1000, toM: 1200 },
          { kind: "paved", fromM: 1500, toM: 1700 },
          { kind: "scramble", fromM: 1800, toM: 1900 },
        ],
      }),
      track,
      [toby],
    );
    expect(layer.spots.map((s) => s.kind)).toEqual(["water", "water", "cattleGrid"]);
    expect(layer.spots[0].title).toBe("Fuente del Moral");
    expect(layer.spots[1].body).toContain("No es potable");
    expect(layer.spots[1].body).toContain("a 30 m del camino");
    expect(layer.spots[2].tone).toBe("danger");
    expect(layer.spots[2].body).toContain("Toby");
    expect(layer.stretches.map((s) => [s.kind, s.tone])).toEqual([
      ["river", "water"],
      ["cliff", "danger"],
      ["paved", "caution"],
      ["scramble", "danger"],
    ]);
    expect(layer.stretches[0].title).toBe("Río Majaceite");
    expect(layer.stretches[0].body).toMatch(/^km 0,2–0,8\./);
    expect(legend(layer).map((l) => l.tone)).toEqual(["water", "danger", "caution"]);
  });

  it("is empty without data or a track", () => {
    expect(trailMapLayer(undefined, track)).toEqual({ spots: [], stretches: [] });
    expect(trailMapLayer(info(), [])).toEqual({ spots: [], stretches: [] });
    expect(legend({ spots: [], stretches: [] })).toEqual([]);
  });
});
