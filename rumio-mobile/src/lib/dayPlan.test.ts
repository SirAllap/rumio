import { describe, expect, it } from "vitest";

import { buildDayPlan, kmAt, walkClock } from "./dayPlan";
import type { TrailPoi } from "./trailPois";

// Flat 10 km profile, a point every 0.5 km.
const flat: [number, number][] = Array.from({ length: 21 }, (_, i) => [i * 0.5, 800]);
// Local Saturday (the phone's time zone; tests run in whatever TZ, use local Date).
const sat = (h: number, m = 0) => new Date(2025, 11, 6, h, m);
const poi = (kind: TrailPoi["kind"], km: number, extra: Partial<TrailPoi> = {}): TrailPoi => ({
  kind,
  lat: 37.9,
  lng: -2.9,
  alongM: km * 1000,
  offM: 20,
  ...extra,
});
const base = { profile: flat, lat: 37.95, lng: -2.85, pois: [] as TrailPoi[], outAndBack: false };

describe("walk clock", () => {
  it("climbs cost time", () => {
    const hill: [number, number][] = [[0, 800], [1, 800], [2, 1100]];
    const c = walkClock(hill, 100);
    expect(c[2]).toBe(100);
    expect(c[1]).toBeLessThan(50); // the flat km is quicker than the steep one
    expect(kmAt(hill, c, c[1])).toBeCloseTo(1);
  });
});

describe("buildDayPlan", () => {
  it("never adds time: it ends when the route's own time says, stops included", () => {
    for (const oneWayMin of [45, 90, 110, 130, 170, 245, 300, 420])
      for (const h of [8, 10, 12, 13, 15])
        for (const outAndBack of [false, true]) {
          const p = buildDayPlan({ ...base, start: sat(h), oneWayMin, outAndBack });
          const total = oneWayMin * (outAndBack ? 2 : 1);
          expect(p.walkMin + p.stopMin).toBe(total);
          expect(p.end.getTime() - p.start.getTime()).toBe(total * 60_000);
          for (const s of p.stops) expect(s.atWalkMin).toBeLessThan(p.walkMin);
        }
  });

  it("short morning walk: no stops, finish for lunch", () => {
    const p = buildDayPlan({ ...base, start: sat(10), oneWayMin: 90 });
    expect(p.stops).toHaveLength(0);
    expect(p.end.getHours()).toBe(11);
    expect(p.notes.map((n) => n.kind)).not.toContain("lunchLate");
  });

  it("2 h walk: one 15-min snack at a viewpoint near halfway", () => {
    const p = buildDayPlan({ ...base, start: sat(9), oneWayMin: 120, pois: [poi("water", 2), poi("viewpoint", 5.5, { name: "Mirador" })] });
    expect(p.stops).toHaveLength(1);
    expect(p.stops[0]).toMatchObject({ kind: "snack", minutes: 15 });
    expect(p.stops[0].poi?.name).toBe("Mirador");
    expect(p.end.getHours() * 60 + p.end.getMinutes()).toBe(11 * 60);
  });

  it("walking over 14:00: lunch stop with a picnic spot, bring food", () => {
    const p = buildDayPlan({ ...base, start: sat(11), oneWayMin: 300, pois: [poi("picnic", 6.2)] });
    const lunch = p.stops.find((s) => s.kind === "lunch")!;
    expect(lunch.minutes).toBe(45);
    expect(lunch.poi?.kind).toBe("picnic");
    expect(p.notes.map((n) => n.kind)).toContain("lunchOnTrail");
    expect(p.walkMin + p.stopMin).toBe(300);
    expect(p.stopMin).toBeGreaterThanOrEqual(45);
  });

  it("out and back: doubles the walk; lunch at the far end when it's around 14:00", () => {
    const p = buildDayPlan({ ...base, start: sat(11, 30), oneWayMin: 150, outAndBack: true, pois: [poi("waterfall", 9.8, { name: "Cascada" })] });
    expect(p.walkMin + p.stopMin).toBe(300);
    const lunch = p.stops.find((s) => s.kind === "lunch")!;
    expect(lunch.poi?.name).toBe("Cascada");
    expect(lunch.km).toBeGreaterThan(9);
  });

  it("starting 12:00 for 3 h with no lunch window → finishing late: warns and suggests an earlier start", () => {
    // Lunch would be at 2 h walking but you'd finish 15:00+snack → late-ish
    const p = buildDayPlan({ ...base, start: sat(13, 30), oneWayMin: 160 });
    const late = p.notes.find((n) => n.kind === "lunchLate")!;
    expect(late.level).toBe("warn");
    expect(late.es).toMatch(/cocinas/);
    expect(p.startForLunch).toBeDefined();
  });

  it("warns when finishing after sunset (December)", () => {
    const p = buildDayPlan({ ...base, start: sat(15), oneWayMin: 180 });
    expect(p.notes.some((n) => n.kind === "dark")).toBe(true);
  });
});
