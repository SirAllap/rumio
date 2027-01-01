import { describe, expect, it } from "vitest";

import majaceite from "./__fixtures__/majaceite-profile.json";
import { cleanTitle, climb, distanceKm, figures, hm, km, smooth, type Profile } from "./figures";

const RAW = majaceite as Profile;
// As the API stores it: already smoothed.
const PROFILE = smooth(RAW, 6);

describe("climb", () => {
  it("smooths GPS noise before adding up the climb", () => {
    const [up, down] = climb(RAW, 6)!;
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
    expect(f.up).toBe(climb(PROFILE)![0] + climb(PROFILE)![1]); // up + down of the one-way trace
    expect(f.time).toBe("4 h"); // (10.21 / 4.2 + 226 / 500) * 1.4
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

  it("doesn't smooth the API's own profile a second time", () => {
    const hills: Profile = Array.from({ length: 200 }, (_, i) => [i * 0.12, i % 10 < 5 ? 100 + (i % 5) * 20 : 200 - (i % 5) * 20]);
    expect(climb(hills)![0]).toBeGreaterThan(1000);
  });

  it("shows the stored climb, like the app", () => {
    const r = { ...base, id: 99999, distance_km: 8 };
    expect(figures({ ...r, route_type: "loop", elevation_gain_m: 213.6 }).up).toBe(214);
    // Drawn downhill: the stored one is for the harder direction.
    expect(figures({ ...r, route_type: "point_to_point", elevation_gain_m: 1317 }).up).toBe(1317);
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
