import { describe, expect, it } from "vitest";

import { bestDay, type DayForecast, weatherScore } from "./weekend";

const day = (o: Partial<DayForecast> = {}): DayForecast => ({
  date: "2026-11-21",
  code: 1,
  tMax: 19,
  tMin: 9,
  rainProb: 5,
  windMax: 12,
  ...o,
});
const rain = { rainProb: 90, code: 63 };

describe("how good a day is", () => {
  it("scores mild dry days high and storms/heat low", () => {
    expect(weatherScore(day())).toBeGreaterThanOrEqual(90);
    expect(weatherScore(day({ code: 95, rainProb: 80 }))).toBeLessThan(40);
    expect(weatherScore(day({ tMax: 38 }))).toBeLessThan(60);
  });

  it("finds the best of the week, the other weekend day first", () => {
    const now = new Date(2026, 10, 19, 9); // Thursday
    const week = [day({ date: "2026-11-20" }), day({ date: "2026-11-21", rainProb: 35, code: 3 }), day({ date: "2026-11-22", ...rain }), day({ date: "2026-12-01" })];
    expect(bestDay(week, now)?.date).toBe("2026-11-20");
    expect(bestDay(week, now, "2026-11-22")?.date).toBe("2026-11-21");
    expect(bestDay([day({ date: "2026-11-21", ...rain }), week[0]], now, "2026-11-22")?.date).toBe("2026-11-20");
    expect(bestDay(undefined, now)).toBeNull();
  });
});
