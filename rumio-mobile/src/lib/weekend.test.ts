import { describe, expect, it } from "vitest";

import { rankForWeekend, verdict, weatherScore, weekendDates } from "./weekend";

const day = (o: Partial<Parameters<typeof weatherScore>[0]> = {}) => ({
  date: "2026-11-21",
  code: 1,
  tMax: 19,
  tMin: 9,
  rainProb: 5,
  windMax: 12,
  ...o,
});

describe("weekend planner", () => {
  it("finds next Saturday and Sunday", () => {
    expect(weekendDates(new Date(2026, 10, 16))).toEqual(["2026-11-21", "2026-11-22"]); // Monday
    expect(weekendDates(new Date(2026, 10, 21))).toEqual(["2026-11-21", "2026-11-22"]); // Saturday
    expect(weekendDates(new Date(2026, 10, 22))).toEqual(["2026-11-21", "2026-11-22"]); // Sunday
  });
  it("scores mild dry days high and storms/heat low", () => {
    expect(weatherScore(day())).toBeGreaterThanOrEqual(90);
    expect(verdict(weatherScore(day()))).toBe("perfect");
    expect(weatherScore(day({ code: 95, rainProb: 80 }))).toBeLessThan(40);
    expect(weatherScore(day({ tMax: 38 }))).toBeLessThan(60);
  });
  it("picks the better day and blends in the rating", () => {
    const r = rankForWeekend([day({ date: "sat", rainProb: 90, code: 63 }), day({ date: "sun" })], 5)!;
    expect(r.best.date).toBe("sun");
    const low = rankForWeekend([day()], 2)!;
    expect(r.score).toBeGreaterThan(low.score);
    expect(rankForWeekend([], 4)).toBeNull();
  });
});
