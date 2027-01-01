import { describe, expect, it } from "vitest";

import majaceite from "./__fixtures__/majaceite-profile.json";
import { cleanTitle, climb, distanceKm, figures, hm, km, type Profile } from "./figures";

const PROFILE = majaceite as Profile;

describe("climb", () => {
  it("smooths GPS noise before adding up the climb", () => {
    const [up, down] = climb(PROFILE)!;
    expect(up).toBeGreaterThanOrEqual(207);
    expect(up).toBeLessThanOrEqual(211);
    expect(down).toBeGreaterThanOrEqual(30);
    expect(down).toBeLessThanOrEqual(34);
  });

  it("ignores profiles too short to trust", () => {
    expect(climb([[0, 100], [1, 200]])).toBeNull();
    expect(climb(null)).toBeNull();
  });
});

describe("hm", () => {
  it("rounds to five minutes", () => {
    expect(hm(2.93)).toBe("2 h 55");
    expect(hm(3.01)).toBe("3 h");
    expect(hm(0.66)).toBe("40 min");
  });
});

describe("km", () => {
  it("uses a decimal comma under 10 km", () => {
    expect(km(5.105)).toBe("5,1 km");
    expect(km(21.4)).toBe("21 km");
  });
});

describe("figures", () => {
  const base = { distance_km: 5.105, elevation_profile: PROFILE };

  it("doubles a linear route that is walked back (out and back)", () => {
    const f = figures({ ...base, id: 318, route_type: "point_to_point" });
    expect(f.mode).toBe("iv");
    expect(f.distanceLabel).toBe("10,2 km ida y vuelta");
    expect(f.up).toBeGreaterThan(235); // up + down of the one-way trace
    expect(f.time).toBe("4 h 05");
    expect(f.estimated).toBe(false);
  });

  it("keeps one-way routes one way and counts the climb in their direction", () => {
    const f = figures({ ...base, id: 592, route_type: "point_to_point" });
    expect(f.mode).toBe("ida");
    expect(f.distanceLabel).toBe("5,1 km solo ida");
    expect(f.up).toBeLessThan(215);
  });

  it("labels linear routes with no editorial info as one direction", () => {
    const f = figures({ ...base, id: 99999, route_type: "point_to_point" });
    expect(f.mode).toBe("unknown");
    expect(f.distanceLabel).toBe("5,1 km por sentido");
  });

  it("shows the stored climb of a loop, like the app, unless it's from a raw track", () => {
    const own = figures({ ...base, id: 99999, route_type: "loop" }).up;
    expect(figures({ ...base, id: 99999, route_type: "loop", elevation_gain_m: own + 4.3 }).up).toBe(own + 4);
    expect(figures({ ...base, id: 99999, route_type: "loop", elevation_gain_m: own * 3 }).up).toBe(own);
  });

  it("marks loops and estimates when there is no profile", () => {
    const f = figures({ id: 1, route_type: "loop", distance_km: 8, elevation_profile: [] });
    expect(f.distanceLabel).toBe("8,0 km circular");
    expect(f.estimated).toBe(true);
    expect(f.time).toBe("2 h 40");
  });

  it("shows the API's time, unless it's for another way of walking it", () => {
    const r = { ...base, id: 99999, route_type: "point_to_point" };
    expect(figures({ ...r, duration_min: 134 }).time).toBe("2 h 15");
    expect(figures({ ...r, duration_min: 600 }).time).toBe(figures(r).time);
  });
});

describe("cleanTitle", () => {
  it("splits the signpost code and fixes all-caps names", () => {
    expect(cleanTitle("SL-A 118 RIO MAJACEITE")).toEqual({ title: "Rio Majaceite", code: "SL-A 118" });
    expect(cleanTitle("[CIMA CD08] El Boyar")).toEqual({ title: "El Boyar", code: "CIMA CD08" });
    expect(cleanTitle("Sendero de la Garganta Verde")).toEqual({ title: "Sendero de la Garganta Verde", code: "" });
  });
});

describe("distanceKm", () => {
  it("measures straight-line distance", () => {
    expect(distanceKm([-5.5065, 36.7617], [-5.4665, 36.7617])).toBeCloseTo(3.57, 1);
  });
});
