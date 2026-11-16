/**
 * "Plan the weekend": rank routes by the forecast at their start on Saturday
 * and Sunday, together with how well they're rated.
 */
export interface DayForecast {
  date: string; // YYYY-MM-DD
  code: number; // WMO weather code
  tMax: number;
  tMin: number;
  rainProb: number; // %
  windMax: number; // km/h
}

/** Next Saturday and Sunday (today counts if it's already the weekend). */
export function weekendDates(now: Date = new Date()): [string, string] {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = d.getDay(); // 0 Sun … 6 Sat
  const toSat = dow === 0 ? -1 : 6 - dow;
  const sat = new Date(d);
  sat.setDate(d.getDate() + toSat);
  const sun = new Date(sat);
  sun.setDate(sat.getDate() + 1);
  const iso = (x: Date) =>
    `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  return [iso(sat), iso(sun)];
}

/** 0–100: how good a day is for walking (rain, storms, heat/cold, wind). */
export function weatherScore(f: DayForecast): number {
  let s = 100;
  s -= f.rainProb * 0.6;
  if ([95, 96, 99].includes(f.code)) s -= 40; // thunderstorms
  else if (f.code >= 61 && f.code <= 82) s -= 15; // rain / showers
  else if (f.code >= 71 && f.code <= 77) s -= 10; // snow
  // Comfortable when the day's high is 12–24 °C.
  if (f.tMax > 24) s -= (f.tMax - 24) * 3;
  if (f.tMax < 12) s -= (12 - f.tMax) * 2.5;
  if (f.windMax > 25) s -= (f.windMax - 25) * 1.2;
  return Math.max(0, Math.min(100, Math.round(s)));
}

export type DayVerdict = "perfect" | "good" | "fair" | "bad";
export function verdict(score: number): DayVerdict {
  if (score >= 80) return "perfect";
  if (score >= 60) return "good";
  if (score >= 40) return "fair";
  return "bad";
}

/**
 * Overall score: 70 % weather of the better weekend day, 30 % rating (routes
 * without reviews count as 3.5/5 so they aren't buried).
 */
export function rankForWeekend(
  days: DayForecast[],
  ratingAvg: number | null | undefined,
): { best: DayForecast; weather: number; score: number } | null {
  if (days.length === 0) return null;
  let best = days[0];
  let bestW = weatherScore(best);
  for (const d of days.slice(1)) {
    const w = weatherScore(d);
    if (w > bestW) {
      best = d;
      bestW = w;
    }
  }
  const rating = ratingAvg ?? 3.5;
  return { best, weather: bestW, score: Math.round(bestW * 0.7 + (rating / 5) * 30) };
}

interface OMDaily {
  time?: string[];
  weathercode?: number[];
  temperature_2m_max?: number[];
  temperature_2m_min?: number[];
  precipitation_probability_max?: (number | null)[];
  windspeed_10m_max?: number[];
}

/** Forecast for several points at once (one Open-Meteo request). */
export async function fetchWeekendForecasts(
  points: { latitude: number; longitude: number }[],
  [sat, sun]: [string, string],
): Promise<DayForecast[][]> {
  if (points.length === 0) return [];
  const url =
    "https://api.open-meteo.com/v1/forecast?" +
    `latitude=${points.map((p) => p.latitude.toFixed(4)).join(",")}` +
    `&longitude=${points.map((p) => p.longitude.toFixed(4)).join(",")}` +
    "&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max,windspeed_10m_max" +
    `&timezone=auto&start_date=${sat}&end_date=${sun}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`forecast ${res.status}`);
  const json = (await res.json()) as { daily?: OMDaily } | { daily?: OMDaily }[];
  const list = Array.isArray(json) ? json : [json];
  return list.map((loc) => {
    const d = loc.daily ?? {};
    return (d.time ?? []).map((date, i) => ({
      date,
      code: d.weathercode?.[i] ?? 0,
      tMax: d.temperature_2m_max?.[i] ?? 18,
      tMin: d.temperature_2m_min?.[i] ?? 8,
      rainProb: d.precipitation_probability_max?.[i] ?? 0,
      windMax: d.windspeed_10m_max?.[i] ?? 0,
    }));
  });
}
