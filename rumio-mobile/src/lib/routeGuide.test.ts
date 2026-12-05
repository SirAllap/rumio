import { describe, expect, it } from "vitest";

import { hasGuide, hm, interleavePhotos, monthBars } from "./routeGuide";
import type { WaypointPhoto } from "./types";

const ph = (url: string): WaypointPhoto => ({ source: "google", url, thumb: url, author: "", license: "", page: "" });

describe("route guides", () => {
  it("knows when there's a guide", () => {
    expect(hasGuide(undefined)).toBe(false);
    expect(hasGuide({})).toBe(false);
    expect(hasGuide({ summary: "Cascada" })).toBe(true);
  });

  it("interleaves places so the first swipes show different spots, capped", () => {
    const out = interleavePhotos([
      { caption: "A", photos: [ph("a1"), ph("a2"), ph("a3"), ph("a4"), ph("a5")] },
      { caption: "B", photos: [ph("b1"), ph("a1")] },
    ]);
    expect(out.map((p) => p.url)).toEqual(["a1", "b1", "a2", "a3", "a4"]);
    expect(out[1].caption).toBe("B");
    const many = interleavePhotos(Array.from({ length: 5 }, (_, i) => ({ caption: `${i}`, photos: [1, 2, 3, 4].map((n) => ph(`${i}-${n}`)) })));
    expect(many).toHaveLength(10);
  });

  it("formats hours and minutes", () => {
    expect(hm(45)).toBe("45 min");
    expect(hm(180)).toBe("3 h");
    expect(hm(195)).toBe("3 h 15 min");
  });

  it("uses walkers' months once there are a few, else the guide's best months", () => {
    const few = { count: 2, timed: 0, median_min: null, months: [0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
    expect(monthBars(few, [3, 4])).toEqual({ values: [0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0], fromPeople: false });
    const lots = { ...few, count: 5, months: [0, 3, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
    expect(monthBars(lots, [3])?.fromPeople).toBe(true);
    expect(monthBars(undefined, undefined)).toBeNull();
  });
});
