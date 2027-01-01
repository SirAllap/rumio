import { describe, expect, it } from "vitest";

import {
  addDaysIso,
  betterStart,
  buildRecommendations,
  FORECAST_HORIZON_DAYS,
  hasHighVariation,
  hourPenalty,
  isWetCode,
  localTimeLabel,
  parseLocal,
  seasonFor,
  sliceWindow,
  suggestBestStart,
  summarizeWindow,
  tripDateRange,
  weatherDescription,
  weatherEmoji,
  weatherIcon,
  type HourlyPoint,
  type TripForecast,
} from "./weather";

describe("weatherDescription", () => {
  it("maps known Open-Meteo codes", () => {
    expect(weatherDescription(0)).toBe("Clear sky");
    expect(weatherDescription(65)).toBe("Heavy rain");
    expect(weatherDescription(95)).toBe("Thunderstorm");
  });
  it("falls back for unknown codes", () => {
    expect(weatherDescription(1234)).toBe("Unknown");
  });
});

describe("weatherIcon", () => {
  it("maps codes to an Ionicons glyph", () => {
    expect(weatherIcon(0)).toBe("sunny-outline");
    expect(weatherIcon(63)).toBe("rainy-outline");
    expect(weatherIcon(75)).toBe("snow-outline");
  });
  it("falls back to a cloud for unknown codes", () => {
    expect(weatherIcon(4242)).toBe("cloud-outline");
  });
});

/** Build an hourly point with sensible defaults. */
function hour(time: string, p: Partial<HourlyPoint> = {}): HourlyPoint {
  return {
    time,
    temperature: 15,
    apparentTemperature: 15,
    precipitationProbability: 0,
    precipitation: 0,
    windspeed: 5,
    weathercode: 0,
    isDay: true,
    ...p,
  };
}

const DATE = "2026-06-29";

/** A calm, pleasant day from 06:00 to 20:00. */
function calmForecast(): TripForecast {
  const hours: HourlyPoint[] = [];
  for (let h = 0; h < 24; h++) {
    const hh = String(h).padStart(2, "0");
    hours.push(
      hour(`${DATE}T${hh}:00`, {
        temperature: 14 + Math.max(0, 6 - Math.abs(14 - h)),
        apparentTemperature: 14 + Math.max(0, 6 - Math.abs(14 - h)),
        isDay: h >= 6 && h < 20,
      })
    );
  }
  return {
    latitude: 41,
    longitude: 2,
    timezone: "Europe/Madrid",
    hours,
    days: [
      {
        date: DATE,
        sunrise: `${DATE}T06:30`,
        sunset: `${DATE}T21:00`,
        tempMax: 20,
        tempMin: 14,
      },
    ],
    fetchedAt: Date.now(),
  };
}

describe("parseLocal", () => {
  it("orders times correctly regardless of host timezone", () => {
    expect(parseLocal("2026-06-29T10:00")).toBeLessThan(
      parseLocal("2026-06-29T11:00")
    );
    expect(parseLocal("2026-06-29T23:00")).toBeLessThan(
      parseLocal("2026-06-30T00:00")
    );
  });

  it("returns NaN for garbage", () => {
    expect(Number.isNaN(parseLocal("nope"))).toBe(true);
  });
});

describe("localTimeLabel", () => {
  it("extracts HH:MM", () => {
    expect(localTimeLabel("2026-06-29T08:15")).toBe("08:15");
  });
});

describe("addDaysIso", () => {
  it("adds and subtracts whole days, rolling months/years", () => {
    expect(addDaysIso("2026-06-29", 1)).toBe("2026-06-30");
    expect(addDaysIso("2026-06-29", 2)).toBe("2026-07-01");
    expect(addDaysIso("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDaysIso("2026-06-29T09:00", 1)).toBe("2026-06-30");
  });
});

describe("tripDateRange", () => {
  const today = "2026-06-28";

  it("keeps a short same-day trip within a day of slack", () => {
    // 3h trip → ceil((1 day + 0.125 day)) = 2 days, so a late start that
    // spills past midnight (and the best-start scan) still has data.
    const { startDate, endDate } = tripDateRange("2026-06-29", 180, today);
    expect(startDate).toBe("2026-06-29");
    expect(endDate).toBe("2026-07-01");
  });

  it("spans the full duration of a multi-day trip (plus a day of slack)", () => {
    // 131h35m ≈ 5.48 days → ceil(1 + 5.48) = 7 extra days.
    const { startDate, endDate } = tripDateRange("2026-06-29", 7895, today);
    expect(startDate).toBe("2026-06-29");
    expect(endDate).toBe("2026-07-06");
  });

  it("clamps the end to Open-Meteo's forecast horizon", () => {
    // A long trip far in the future can't exceed what the API serves.
    const horizon = addDaysIso(today, FORECAST_HORIZON_DAYS);
    const { endDate } = tripDateRange("2026-07-10", 7895, today);
    expect(endDate).toBe(horizon);
  });

  it("never returns an end before the start", () => {
    const { startDate, endDate } = tripDateRange("2026-07-20", 60, today);
    // Start is already past the horizon; end is pinned to the start.
    expect(endDate >= startDate).toBe(true);
  });
});

describe("isWetCode / weatherEmoji", () => {
  it("classifies wet vs dry", () => {
    expect(isWetCode(0)).toBe(false);
    expect(isWetCode(3)).toBe(false);
    expect(isWetCode(45)).toBe(false);
    expect(isWetCode(61)).toBe(true);
    expect(isWetCode(95)).toBe(true);
  });

  it("has an emoji for known and unknown codes", () => {
    expect(weatherEmoji(0)).toBe("☀️");
    expect(weatherEmoji(12345)).toBe("❓");
  });
});

describe("sliceWindow", () => {
  it("brackets the trip window inclusive of boundary hours", () => {
    const fc = calmForecast();
    // 10:00 + 3h → 13:00. Expect hours 10,11,12,13.
    const w = sliceWindow(fc, `${DATE}T10:00`, 180);
    expect(w.map((h) => localTimeLabel(h.time))).toEqual([
      "10:00",
      "11:00",
      "12:00",
      "13:00",
    ]);
  });

  it("rounds out partial hours on both ends", () => {
    const fc = calmForecast();
    // 10:30 + 90min → 12:00. Floor to 10:00, ceil to 12:00 → 10,11,12.
    const w = sliceWindow(fc, `${DATE}T10:30`, 90);
    expect(w.map((h) => localTimeLabel(h.time))).toEqual([
      "10:00",
      "11:00",
      "12:00",
    ]);
  });

  it("returns nothing for an unparseable start", () => {
    expect(sliceWindow(calmForecast(), "bad", 60)).toEqual([]);
  });
});

describe("hasHighVariation", () => {
  it("is false for a steady window", () => {
    const hours = [
      hour(`${DATE}T10:00`, { apparentTemperature: 16 }),
      hour(`${DATE}T11:00`, { apparentTemperature: 17 }),
    ];
    expect(hasHighVariation(hours)).toBe(false);
  });

  it("flags a big temperature swing", () => {
    const hours = [
      hour(`${DATE}T10:00`, { apparentTemperature: 12 }),
      hour(`${DATE}T11:00`, { apparentTemperature: 20 }),
    ];
    expect(hasHighVariation(hours)).toBe(true);
  });

  it("flags a big rain-chance swing", () => {
    const hours = [
      hour(`${DATE}T10:00`, { precipitationProbability: 5 }),
      hour(`${DATE}T11:00`, { precipitationProbability: 70 }),
    ];
    expect(hasHighVariation(hours)).toBe(true);
  });
});

describe("summarizeWindow", () => {
  it("returns null for an empty window", () => {
    expect(summarizeWindow([])).toBeNull();
  });

  it("aggregates averages, extremes and dominant code", () => {
    const hours = [
      hour(`${DATE}T10:00`, { temperature: 10, apparentTemperature: 9, windspeed: 10 }),
      hour(`${DATE}T11:00`, { temperature: 20, apparentTemperature: 21, windspeed: 30 }),
    ];
    const s = summarizeWindow(hours)!;
    expect(s.tempAvg).toBe(15);
    expect(s.tempMin).toBe(10);
    expect(s.tempMax).toBe(20);
    expect(s.apparentAvg).toBe(15);
    expect(s.windMax).toBe(30);
  });

  it("surfaces the worst code when codes tie for most common", () => {
    const hours = [
      hour(`${DATE}T10:00`, { weathercode: 0 }),
      hour(`${DATE}T11:00`, { weathercode: 61 }),
    ];
    // tie 1–1 → prefer the wetter (higher) code so rain isn't hidden.
    expect(summarizeWindow(hours)!.dominantCode).toBe(61);
  });

  it("reports daylight coverage", () => {
    const day = summarizeWindow([hour(`${DATE}T10:00`, { isDay: true })])!;
    const night = summarizeWindow([hour(`${DATE}T22:00`, { isDay: false })])!;
    expect(day.allDaylight).toBe(true);
    expect(night.allDaylight).toBe(false);
  });
});

describe("seasonFor", () => {
  it("maps months in the northern hemisphere", () => {
    expect(seasonFor("2026-07-01", 41)).toBe("summer");
    expect(seasonFor("2026-01-01", 41)).toBe("winter");
  });

  it("flips for the southern hemisphere", () => {
    expect(seasonFor("2026-07-01", -33)).toBe("winter");
    expect(seasonFor("2026-01-01", -33)).toBe("summer");
  });
});

describe("hourPenalty", () => {
  it("penalises heat, rain and darkness over a mild daylight hour", () => {
    const mild = hourPenalty(hour(`${DATE}T10:00`, { apparentTemperature: 14 }));
    const hot = hourPenalty(hour(`${DATE}T14:00`, { apparentTemperature: 34 }));
    const wet = hourPenalty(
      hour(`${DATE}T14:00`, { precipitationProbability: 90, precipitation: 3 })
    );
    const dark = hourPenalty(hour(`${DATE}T05:00`, { isDay: false }));
    expect(hot).toBeGreaterThan(mild);
    expect(wet).toBeGreaterThan(mild);
    expect(dark).toBeGreaterThan(mild);
  });
});

describe("suggestBestStart", () => {
  it("prefers the cool morning when afternoons are scorching", () => {
    const fc = calmForecast();
    // Bake a heat spike into the afternoon.
    for (const h of fc.hours) {
      const hr = Number(localTimeLabel(h.time).slice(0, 2));
      if (hr >= 12 && hr <= 17) {
        h.temperature = 36;
        h.apparentTemperature = 38;
      }
    }
    const best = suggestBestStart(fc, DATE, 120)!;
    const bestHour = Number(best.time.slice(0, 2));
    expect(bestHour).toBeLessThan(12);
  });
});

describe("buildRecommendations", () => {
  function recsFor(hours: HourlyPoint[], startIso: string, durationMin: number) {
    const fc = calmForecast();
    const summary = summarizeWindow(hours)!;
    return buildRecommendations({
      summary,
      day: fc.days[0],
      date: DATE,
      lat: 41,
      startIso,
      durationMin,
    });
  }

  it("warns about dangerous heat", () => {
    const hours = [
      hour(`${DATE}T13:00`, { apparentTemperature: 36 }),
      hour(`${DATE}T14:00`, { apparentTemperature: 38 }),
    ];
    const recs = recsFor(hours, `${DATE}T13:00`, 60);
    expect(recs.some((r) => r.level === "danger" && /heat/i.test(r.text))).toBe(
      true
    );
  });

  it("warns about heat for dogs well before it's hot for people", () => {
    const fc = calmForecast();
    const hours = [
      hour(`${DATE}T11:00`, { temperature: 25, apparentTemperature: 24 }),
      hour(`${DATE}T12:00`, { temperature: 26, apparentTemperature: 25 }),
    ];
    const summary = summarizeWindow(hours)!;
    const base = { summary, day: fc.days[0], date: DATE, lat: 41, startIso: `${DATE}T11:00`, durationMin: 60 };
    expect(buildRecommendations(base).some((r) => /dogs/i.test(r.text))).toBe(false);
    expect(buildRecommendations({ ...base, dogs: 2 }).some((r) => r.level === "warn" && /dogs/i.test(r.text))).toBe(true);
  });

  it("warns when the trip ends after sunset", () => {
    const hours = [
      hour(`${DATE}T20:00`, { isDay: true }),
      hour(`${DATE}T21:00`, { isDay: false }),
    ];
    // sunset is 21:00; a 90-min trip from 20:00 ends 21:30.
    const recs = recsFor(hours, `${DATE}T20:00`, 90);
    expect(recs.some((r) => /sunset|headlamp/i.test(r.text))).toBe(true);
  });

  it("reassures on a calm, pleasant window and always adds a seasonal tip", () => {
    const hours = [
      hour(`${DATE}T09:00`, { apparentTemperature: 16 }),
      hour(`${DATE}T10:00`, { apparentTemperature: 17 }),
    ];
    const recs = recsFor(hours, `${DATE}T09:00`, 60);
    expect(recs[0].level).toBe("good");
    expect(recs.some((r) => /summer/i.test(r.text))).toBe(true);
    expect(recs.every((r) => r.level !== "danger")).toBe(true);
  });

  it("flags likely rain", () => {
    const hours = [
      hour(`${DATE}T10:00`, { precipitationProbability: 80, precipitation: 3, weathercode: 63 }),
      hour(`${DATE}T11:00`, { precipitationProbability: 75, precipitation: 2, weathercode: 63 }),
    ];
    const recs = recsFor(hours, `${DATE}T10:00`, 60);
    expect(recs.some((r) => /rain|waterproof|shell/i.test(r.text))).toBe(true);
  });
});

describe("betterStart", () => {
  it("leaves a good hour alone", () => {
    expect(betterStart(calmForecast(), DATE, "10:00", 120)).toBeNull();
  });
  it("moves you away from the rain", () => {
    const f = calmForecast();
    f.hours = f.hours.map((h) => (Number(h.time.slice(11, 13)) >= 12 ? { ...h, precipitation: 3, precipitationProbability: 90 } : h));
    const t = betterStart(f, DATE, "13:00", 120);
    expect(t).not.toBeNull();
    expect(t! < "11:00").toBe(true);
  });
});
