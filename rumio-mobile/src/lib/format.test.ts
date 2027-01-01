import { afterEach, describe, expect, it } from "vitest";

import {
  formatClock,
  formatDistance,
  formatDuration,
  formatElevation,
  formatMonthYear,
  formatPace,
  formatSpeed,
  recordedMinutes,
  routeMinutes,
} from "./format";
import { setPaceValue, STOPS } from "./format";
import { setUnits } from "./units";

describe("formatDuration", () => {
  it("formats minutes under an hour", () => {
    expect(formatDuration(45)).toBe("45 min");
  });
  it("formats hours and minutes", () => {
    expect(formatDuration(135)).toBe("2 h 15 min");
  });
  it("rounds the total first (no '1h 60min')", () => {
    expect(formatDuration(119.6)).toBe("2 h");
    expect(formatDuration(59.6)).toBe("1 h");
  });
});

describe("formatDistance", () => {
  it("uses metres under 1 km", () => {
    expect(formatDistance(0.4)).toBe("400 m");
  });
  it("uses km at or above 1 km", () => {
    expect(formatDistance(5.689)).toBe("5.69 km");
    expect(formatDistance(59.004)).toBe("59 km");
    expect(formatDistance(12.46)).toBe("12.5 km");
  });
});

describe("formatElevation", () => {
  it("rounds to whole metres", () => {
    expect(formatElevation(123.5)).toBe("124 m");
    expect(formatElevation(0)).toBe("0 m");
  });
});

describe("formatClock", () => {
  it("uses M:SS under an hour", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
  });
  it("uses H:MM:SS at or above an hour", () => {
    expect(formatClock(3661)).toBe("1:01:01");
  });
  it("clamps negatives to zero", () => {
    expect(formatClock(-5)).toBe("0:00");
  });
});

describe("formatMonthYear", () => {
  it("formats an ISO date as 'Month YYYY'", () => {
    expect(formatMonthYear("2024-08-15T10:00:00Z")).toBe("August 2024");
  });
  it("accepts a midday timestamp", () => {
    expect(formatMonthYear("2024-01-15T12:00:00Z")).toBe("January 2024");
  });
  it("returns an empty string on an unparseable date", () => {
    expect(formatMonthYear("not-a-date")).toBe("");
  });
});

describe("formatPace", () => {
  it("returns a dash without enough movement", () => {
    expect(formatPace(0, 0)).toBe("—");
    expect(formatPace(10, 30)).toBe("—");
  });
  it("computes minutes per km", () => {
    // 1 km in 300 s = 5:00 /km
    expect(formatPace(1000, 300)).toBe("5:00 /km");
    // 2 km in 600 s = 5:00 /km
    expect(formatPace(2000, 600)).toBe("5:00 /km");
  });
});

describe("imperial units", () => {
  afterEach(() => setUnits("metric"));

  it("formats distance, elevation, speed and pace in miles and feet", () => {
    setUnits("imperial");
    expect(formatDistance(10)).toBe("6.21 mi");
    expect(formatDistance(0.05)).toBe("164 ft");
    expect(formatElevation(100)).toBe("328 ft");
    expect(formatSpeed(10)).toBe("6.2 mph");
    expect(formatPace(1609.344, 600)).toBe("10:00 /mi");
  });

  it("stays metric by default", () => {
    expect(formatDistance(10)).toBe("10 km");
    expect(formatElevation(100)).toBe("100 m");
    expect(formatSpeed(10)).toBe("10.0 km/h");
  });
});

describe("route times", () => {
  const barrida = { distance_km: 10.3, elevation_gain_m: 367 };
  it("doesn't trust the old flat 4.5 km/h: climb and stops count", () => {
    expect(recordedMinutes({ ...barrida, duration_min: 137 })).toBe(0);
    expect(routeMinutes({ ...barrida, duration_min: 137 })).toBe(270);
  });
  it("uses the server's estimate, but not as a time somebody took", () => {
    const r = { ...barrida, duration_min: 268, duration_estimated: true };
    expect(routeMinutes(r)).toBe(270);
    expect(recordedMinutes(r)).toBe(0);
  });
  it("keeps what somebody took", () => {
    expect(routeMinutes({ ...barrida, duration_min: 296, duration_estimated: false })).toBe(296);
  });
});

describe("one time everywhere", () => {
  const r = { duration_min: 130, duration_estimated: true, distance_km: 5, elevation_gain_m: 141 };
  afterEach(() => setPaceValue("normal"));
  it("is what the server says at a normal pace", () => {
    expect(routeMinutes(r)).toBe(130);
  });
  it("goes at your pace", () => {
    setPaceValue("relaxed");
    expect(routeMinutes(r)).toBeGreaterThan(150);
    expect(routeMinutes(r, "fast")).toBeLessThan(115);
  });
  it("doesn't break on an empty route", () => {
    expect(routeMinutes({ duration_min: 0, distance_km: 0, elevation_gain_m: 0 })).toBe(0);
    expect(STOPS).toBe(1.4);
  });
});
