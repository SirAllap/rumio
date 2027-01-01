/** Daily forecasts for several trailheads, and how good a day is for walking. */
export interface DayForecast {
  date: string; // YYYY-MM-DD
  code: number; // WMO weather code
  tMax: number;
  tMin: number;
  rainProb: number; // %
  windMax: number; // km/h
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

/**
 * The best of the next seven days for walking; today only while there's time.
 * For a weekend outing (`like`) the other weekend day comes first, if it's any good. */
export function bestDay(days: DayForecast[] | undefined, now: Date, like?: string): DayForecast | null {
  const iso = (n: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const from = iso(now.getHours() >= 12 ? 1 : 0);
  const to = iso(6);
  const top = (list: DayForecast[]) =>
    list.reduce<DayForecast | null>((best, d) => (!best || weatherScore(d) > weatherScore(best) ? d : best), null);
  const week = (days ?? []).filter((d) => d.date >= from && d.date <= to);
  const weekend = (d: string) => [0, 6].includes(new Date(`${d}T12:00`).getDay());
  if (like && weekend(like)) {
    const other = top(week.filter((d) => weekend(d.date)));
    if (other && weatherScore(other) >= 60) return other;
  }
  return top(week);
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
