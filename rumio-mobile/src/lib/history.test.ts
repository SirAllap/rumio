import { describe, expect, it } from "vitest";

import { groupByMonth, personalRecords, recentMonthlyKm, totalsOf } from "./history";
import type { RouteListItem } from "./types";

function route(id: number, created: string, km: number, climb = 0, min = 0): RouteListItem {
  return {
    id,
    title: `r${id}`,
    user: "u",
    activity_type: "hiking",
    difficulty: "easy",
    route_type: "",
    tags: [],
    distance_km: km,
    elevation_gain_m: climb,
    duration_min: min,
    thumbnail: null,
    start_point: null,
    likes_count: 0,
    rating_avg: null,
    rating_count: 0,
    created_at: created,
  };
}

const routes = [
  route(1, "2026-11-05T10:00:00", 9.7, 79, 140),
  route(2, "2026-11-20T10:00:00", 14.6, 290, 200),
  route(3, "2026-10-02T10:00:00", 5, 10, 60),
];

describe("totalsOf", () => {
  it("sums distance, climb and time", () => {
    const t = totalsOf(routes);
    expect(t.count).toBe(3);
    expect(t.km).toBeCloseTo(29.3);
    expect(t.climbM).toBe(379);
    expect(t.minutes).toBe(400);
  });
});

describe("groupByMonth", () => {
  it("groups newest month first, routes newest first, in Spanish", () => {
    const g = groupByMonth(routes, "es");
    expect(g.map((x) => x.key)).toEqual(["2026-11", "2026-10"]);
    expect(g[0].label).toBe("noviembre 2026");
    expect(g[0].routes.map((r) => r.id)).toEqual([2, 1]);
    expect(g[0].km).toBeCloseTo(24.3);
  });
  it("supports English labels and ignores bad dates", () => {
    const g = groupByMonth([...routes, route(9, "nope", 1)], "en");
    expect(g[0].label).toBe("November 2026");
    expect(g.reduce((n, x) => n + x.count, 0)).toBe(3);
  });
});

describe("personalRecords", () => {
  it("finds the longest, the most climb and the longest time", () => {
    const r = personalRecords(routes);
    expect(r.longest?.id).toBe(2);
    expect(r.mostClimb?.id).toBe(2);
    expect(r.longestTime?.id).toBe(2);
  });
  it("returns nulls for no data", () => {
    expect(personalRecords([]).longest).toBeNull();
  });
});

describe("recentMonthlyKm", () => {
  it("returns n months oldest first with zeros for empty months", () => {
    const r = recentMonthlyKm(groupByMonth(routes), 4, new Date(2026, 10, 15), "es");
    expect(r.map((x) => x.key)).toEqual(["2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(r.map((x) => Math.round(x.km))).toEqual([0, 0, 5, 24]);
    expect(r[3].label).toBe("nov");
  });
});

describe("day of the walk", () => {
  it("groups by the day it was walked, not the day the route was saved", () => {
    const r = { id: 1, title: "A", distance_km: 5, elevation_gain_m: 100, duration_min: 60, created_at: "2026-11-02T10:00:00Z", completed_on: "2026-12-26" } as RouteListItem;
    expect(groupByMonth([r]).map((g) => g.key)).toEqual(["2026-12"]);
    expect(groupByMonth([{ ...r, completed_on: undefined }]).map((g) => g.key)).toEqual(["2026-11"]);
  });
});
