import { getLanguage, tx } from "./i18n";
export interface CurrentWeather {
  temperature: number;
  windspeed: number;
  weathercode: number;
}

// Open-Meteo weather codes → short human description.
const WEATHER_CODES: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Rime fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Dense drizzle",
  61: "Slight rain",
  63: "Rain",
  65: "Heavy rain",
  71: "Slight snow",
  73: "Snow",
  75: "Heavy snow",
  80: "Rain showers",
  81: "Rain showers",
  82: "Violent rain showers",
  95: "Thunderstorm",
  96: "Thunderstorm w/ hail",
  99: "Thunderstorm w/ hail",
};

const WEATHER_CODES_ES: Record<number, string> = {
  0: "Despejado",
  1: "Casi despejado",
  2: "Parcialmente nublado",
  3: "Nublado",
  45: "Niebla",
  48: "Niebla con escarcha",
  51: "Llovizna débil",
  53: "Llovizna",
  55: "Llovizna intensa",
  61: "Lluvia débil",
  63: "Lluvia",
  65: "Lluvia fuerte",
  71: "Nieve débil",
  73: "Nieve",
  75: "Nieve intensa",
  80: "Chubascos",
  81: "Chubascos",
  82: "Chubascos fuertes",
  95: "Tormenta",
  96: "Tormenta con granizo",
  99: "Tormenta con granizo",
};

export function weatherDescription(code: number): string {
  if (getLanguage() === "es") return WEATHER_CODES_ES[code] ?? "Desconocido";
  return WEATHER_CODES[code] ?? "Unknown";
}

// Ionicons name per weather code, for the widget glyph.
const WEATHER_ICONS: Record<number, string> = {
  0: "sunny-outline",
  1: "partly-sunny-outline",
  2: "partly-sunny-outline",
  3: "cloud-outline",
  45: "cloudy-outline",
  48: "cloudy-outline",
  51: "rainy-outline",
  53: "rainy-outline",
  55: "rainy-outline",
  61: "rainy-outline",
  63: "rainy-outline",
  65: "rainy-outline",
  71: "snow-outline",
  73: "snow-outline",
  75: "snow-outline",
  80: "rainy-outline",
  81: "rainy-outline",
  82: "thunderstorm-outline",
  95: "thunderstorm-outline",
  96: "thunderstorm-outline",
  99: "thunderstorm-outline",
};

export function weatherIcon(code: number): string {
  return WEATHER_ICONS[code] ?? "cloud-outline";
}

/**
 * Current conditions at a point. Native fetch can call Open-Meteo directly (no
 * CSP restriction like the web app), so no proxy is needed.
 */
export async function getWeather(
  lat: number,
  lng: number,
): Promise<CurrentWeather | null> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current_weather=true`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as { current_weather?: CurrentWeather };
    return data.current_weather ?? null;
  } catch {
    return null;
  }
}

// A compact emoji per weather code, handy for the hourly/daily strips.
const WEATHER_EMOJI: Record<number, string> = {
  0: "☀️",
  1: "🌤️",
  2: "⛅",
  3: "☁️",
  45: "🌫️",
  48: "🌫️",
  51: "🌦️",
  53: "🌦️",
  55: "🌧️",
  61: "🌦️",
  63: "🌧️",
  65: "🌧️",
  71: "🌨️",
  73: "🌨️",
  75: "❄️",
  80: "🌦️",
  81: "🌧️",
  82: "⛈️",
  95: "⛈️",
  96: "⛈️",
  99: "⛈️",
};

export function weatherEmoji(code: number): string {
  return WEATHER_EMOJI[code] ?? "❓";
}

/** Whether a weather code involves precipitation (rain/drizzle/snow/storm). */
export function isWetCode(code: number): boolean {
  // Open-Meteo: 51+ covers drizzle, rain, snow, showers and thunderstorms.
  return code >= 51;
}

// ---------------------------------------------------------------------------
// Trip forecast — plan a future outing and see the weather across its whole
// duration, not just "right now at the start". Backed by Open-Meteo's free
// hourly forecast (no API key, up to ~16 days ahead).
//
// This logic is ported verbatim from the web app (rumio-web/src/lib/weather.ts)
// — it's pure and platform-agnostic. The ONE difference: getTripForecast fetches
// Open-Meteo directly here, the same way the current-weather getWeather above
// does. The web app must proxy through /api/forecast because its CSP forbids the
// cross-origin call; React Native has no such restriction.
// ---------------------------------------------------------------------------

/** How many days ahead the date picker should offer. */
export const FORECAST_MAX_DAYS = 14;

export interface HourlyPoint {
  /** Local wall-clock ISO without offset, e.g. "2026-06-29T10:00". */
  time: string;
  temperature: number; // °C
  apparentTemperature: number; // feels-like °C
  precipitationProbability: number; // %
  precipitation: number; // mm
  windspeed: number; // km/h
  weathercode: number;
  isDay: boolean;
  /** Relative humidity % (missing in forecasts cached before it was asked for). */
  humidity?: number;
  /** Cloud cover % (same). */
  cloudCover?: number;
  /** Sunshine on the ground, W/m² (same): how hot tarmac and rock get. */
  radiation?: number;
}

export interface DayInfo {
  date: string; // "YYYY-MM-DD"
  sunrise: string; // local ISO
  sunset: string; // local ISO
  tempMax: number;
  tempMin: number;
}

export interface TripForecast {
  latitude: number;
  longitude: number;
  /** Trail-local timezone identifier returned by Open-Meteo. */
  timezone: string;
  hours: HourlyPoint[];
  days: DayInfo[];
  /** Epoch ms when this forecast was fetched (for cache staleness/offline). */
  fetchedAt: number;
}

export interface WindowSummary {
  hours: HourlyPoint[];
  tempAvg: number;
  tempMin: number;
  tempMax: number;
  apparentAvg: number;
  apparentMin: number;
  apparentMax: number;
  windAvg: number;
  windMax: number;
  precipTotal: number; // mm
  precipProbMax: number; // %
  /** The most representative weather code over the window. */
  dominantCode: number;
  /** Distinct weather codes seen, most frequent first. */
  codes: number[];
  highVariation: boolean;
  allDaylight: boolean;
}

export type RecommendationLevel = "good" | "info" | "warn" | "danger";

export interface Recommendation {
  level: RecommendationLevel;
  text: string;
}

/**
 * Parse a local wall-clock ISO string ("YYYY-MM-DDTHH:MM") into a
 * timezone-independent comparable number. We deliberately ignore the running
 * machine's timezone: Open-Meteo (timezone=auto) already returns values in the
 * trail's local time, so all we need is a consistent ordering/arithmetic scale.
 */
export function parseLocal(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(iso);
  if (!m) return NaN;
  const [, y, mo, d, h = "0", mi = "0"] = m;
  return Date.UTC(+y, +mo - 1, +d, +h, +mi);
}

/** "2026-06-29T10:00" → "10:00". */
export function localTimeLabel(iso: string): string {
  const m = /T(\d{2}:\d{2})/.exec(iso);
  return m ? m[1] : iso;
}

/** How many days ahead Open-Meteo's free hourly forecast actually reaches. */
export const FORECAST_HORIZON_DAYS = 16;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Today's local date as "YYYY-MM-DD". */
export function isoToday(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** "YYYY-MM-DD" (+/− whole days) → "YYYY-MM-DD". */
export function addDaysIso(date: string, days: number): string {
  const base = parseLocal(date.slice(0, 10));
  if (Number.isNaN(base)) return date;
  const d = new Date(base + days * 86_400_000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(
    d.getUTCDate()
  )}`;
}

/**
 * The [start_date, end_date] range to request so the hourly data covers a trip
 * of `durationMin` that starts anywhere on `startDate`. We add a full day on
 * top of the trip length so a late start that spills past midnight — and the
 * best-start scan, which probes every hour of the day — always has data. The
 * end is clamped to Open-Meteo's forecast horizon (relative to `todayIso`);
 * beyond that the API has nothing, so we simply show as much as exists.
 */
export function tripDateRange(
  startDate: string,
  durationMin: number,
  todayIso: string
): { startDate: string; endDate: string } {
  const dayMin = 24 * 60;
  const spanDays = Math.ceil((dayMin + Math.max(0, durationMin)) / dayMin);
  let endDate = addDaysIso(startDate, spanDays);
  const horizon = addDaysIso(todayIso, FORECAST_HORIZON_DAYS);
  if (endDate > horizon) endDate = horizon;
  if (endDate < startDate) endDate = startDate;
  return { startDate, endDate };
}

/** Build the upstream Open-Meteo request URL spanning the trip. */
export function forecastUrl(
  lat: number,
  lng: number,
  startDate: string,
  endDate: string
): string {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lng),
    hourly:
      "temperature_2m,apparent_temperature,precipitation_probability,precipitation,windspeed_10m,weathercode,is_day,relative_humidity_2m,cloud_cover,shortwave_radiation",
    daily: "sunrise,sunset,temperature_2m_max,temperature_2m_min",
    timezone: "auto",
    start_date: startDate,
    end_date: endDate,
  });
  return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
}

interface OpenMeteoResponse {
  timezone?: string;
  hourly?: {
    time: string[];
    temperature_2m: number[];
    apparent_temperature: number[];
    precipitation_probability: (number | null)[];
    precipitation: number[];
    windspeed_10m: number[];
    weathercode: number[];
    is_day: number[];
    relative_humidity_2m?: (number | null)[];
    cloud_cover?: (number | null)[];
    shortwave_radiation?: (number | null)[];
  };
  daily?: {
    time: string[];
    sunrise: string[];
    sunset: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
  };
}

function parseForecast(
  lat: number,
  lng: number,
  data: OpenMeteoResponse
): TripForecast | null {
  const h = data.hourly;
  const d = data.daily;
  if (!h || !h.time?.length) return null;
  const hours: HourlyPoint[] = h.time.map((time, i) => ({
    time,
    temperature: h.temperature_2m[i],
    apparentTemperature: h.apparent_temperature[i],
    precipitationProbability: h.precipitation_probability[i] ?? 0,
    precipitation: h.precipitation[i] ?? 0,
    windspeed: h.windspeed_10m[i],
    weathercode: h.weathercode[i],
    isDay: h.is_day[i] === 1,
    humidity: h.relative_humidity_2m?.[i] ?? undefined,
    cloudCover: h.cloud_cover?.[i] ?? undefined,
    radiation: h.shortwave_radiation?.[i] ?? undefined,
  }));
  const days: DayInfo[] = (d?.time ?? []).map((date, i) => ({
    date,
    sunrise: d!.sunrise[i],
    sunset: d!.sunset[i],
    tempMax: d!.temperature_2m_max[i],
    tempMin: d!.temperature_2m_min[i],
  }));
  return {
    latitude: lat,
    longitude: lng,
    timezone: data.timezone ?? "auto",
    hours,
    days,
    fetchedAt: Date.now(),
  };
}

/**
 * Fetch the hourly forecast for a given date at a location. Native fetch can
 * call Open-Meteo directly (no CSP restriction like the web app), so there's no
 * same-origin proxy here — just like the current-weather getWeather above.
 */
export async function getTripForecast(
  lat: number,
  lng: number,
  date: string,
  durationMin: number
): Promise<TripForecast | null> {
  try {
    const { startDate, endDate } = tripDateRange(date, durationMin, isoToday());
    const res = await fetch(forecastUrl(lat, lng, startDate, endDate));
    if (!res.ok) return null;
    return parseForecast(lat, lng, (await res.json()) as OpenMeteoResponse);
  } catch {
    return null;
  }
}

function round(n: number, dp = 0): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/**
 * The hourly points covering [start, start + durationMin], inclusive of the
 * hour boundaries on either side so the window is fully bracketed.
 */
export function sliceWindow(
  forecast: TripForecast,
  startIso: string,
  durationMin: number
): HourlyPoint[] {
  const startMs = parseLocal(startIso);
  if (Number.isNaN(startMs)) return [];
  const endMs = startMs + Math.max(0, durationMin) * 60_000;
  const HOUR = 3_600_000;
  const startHour = Math.floor(startMs / HOUR) * HOUR;
  const endHour = Math.ceil(endMs / HOUR) * HOUR;
  return forecast.hours.filter((p) => {
    const t = parseLocal(p.time);
    return t >= startHour && t <= endHour;
  });
}

/**
 * Conditions vary "a lot" when the temperature swings by ≥5°C, rain chance by
 * ≥40 points, or the sky genuinely changes category (clear ↔ wet, etc.).
 */
export function hasHighVariation(hours: HourlyPoint[]): boolean {
  if (hours.length < 2) return false;
  const temps = hours.map((h) => h.apparentTemperature);
  const tempRange = Math.max(...temps) - Math.min(...temps);
  const probs = hours.map((h) => h.precipitationProbability);
  const probRange = Math.max(...probs) - Math.min(...probs);
  const buckets = new Set(hours.map((h) => weatherBucket(h.weathercode)));
  return tempRange >= 5 || probRange >= 40 || buckets.size >= 3;
}

/** Collapse weather codes into coarse buckets for "did the sky change?" checks. */
function weatherBucket(code: number): string {
  if (code <= 1) return "clear";
  if (code <= 3) return "cloud";
  if (code <= 48) return "fog";
  if (code <= 67) return "rain";
  if (code <= 77) return "snow";
  if (code <= 82) return "showers";
  return "storm";
}

/** Aggregate a window of hourly points into a single summary. */
export function summarizeWindow(hours: HourlyPoint[]): WindowSummary | null {
  if (!hours.length) return null;
  const temps = hours.map((h) => h.temperature);
  const app = hours.map((h) => h.apparentTemperature);
  const winds = hours.map((h) => h.windspeed);

  const freq = new Map<number, number>();
  for (const h of hours) freq.set(h.weathercode, (freq.get(h.weathercode) ?? 0) + 1);
  const entries = Array.from(freq.entries());
  const codes = entries
    .sort((a, b) => b[1] - a[1] || b[0] - a[0])
    .map(([code]) => code);
  // Prefer the "worst" (highest) code among any that are tied for most common,
  // so an hour of rain inside a mostly-clear window isn't hidden.
  const topFreq = Math.max(...entries.map(([, c]) => c));
  const dominantCode = Math.max(
    ...entries.filter(([, c]) => c === topFreq).map(([code]) => code)
  );

  return {
    hours,
    tempAvg: round(mean(temps), 1),
    tempMin: round(Math.min(...temps), 1),
    tempMax: round(Math.max(...temps), 1),
    apparentAvg: round(mean(app), 1),
    apparentMin: round(Math.min(...app), 1),
    apparentMax: round(Math.max(...app), 1),
    windAvg: round(mean(winds)),
    windMax: round(Math.max(...winds)),
    precipTotal: round(
      hours.reduce((a, h) => a + h.precipitation, 0),
      1
    ),
    precipProbMax: Math.round(Math.max(...hours.map((h) => h.precipitationProbability))),
    dominantCode,
    codes,
    highVariation: hasHighVariation(hours),
    allDaylight: hours.every((h) => h.isDay),
  };
}

export type Season = "summer" | "autumn" | "winter" | "spring";

/** Meteorological season for a date at a given latitude (hemisphere-aware). */
export function seasonFor(date: string, lat: number): Season {
  const month = Number(date.slice(5, 7));
  const north: Season[] = [
    "winter", "winter", "spring", "spring", "spring", "summer",
    "summer", "summer", "autumn", "autumn", "autumn", "winter",
  ];
  const s = north[(month - 1 + 12) % 12];
  if (lat >= 0) return s;
  // Southern hemisphere: flip.
  const flip: Record<Season, Season> = {
    summer: "winter",
    winter: "summer",
    spring: "autumn",
    autumn: "spring",
  };
  return flip[s];
}

function seasonalTip(season: Season): string {
  switch (season) {
    case "summer":
      return tx(
        "Summer: heat peaks early-to-mid afternoon and storms often build then too — an early-morning start is cooler and safer.",
        "Verano: el calor aprieta a primera hora de la tarde y las tormentas suelen formarse entonces. Salir temprano es más fresco y seguro.",
      );
    case "winter":
      return tx(
        "Winter: days are short and mornings icy. A late-morning start gives you the warmest, brightest hours and a safe daylight margin.",
        "Invierno: días cortos y mañanas heladas. Salir a media mañana te da las horas más templadas y con luz de sobra.",
      );
    case "spring":
      return tx(
        "Spring: weather flips fast and afternoons can turn wet. Start earlier and keep an eye on the hourly trend.",
        "Primavera: el tiempo cambia rápido y las tardes pueden traer lluvia. Sal antes y vigila la evolución por horas.",
      );
    case "autumn":
      return tx(
        "Autumn: comfortable temps but light fades early. Start mid-morning so you finish well before dusk.",
        "Otoño: temperaturas agradables pero oscurece pronto. Sal a media mañana para terminar antes del anochecer.",
      );
  }
}

/**
 * A comfort penalty for a single hour — lower is nicer. Used both to score
 * candidate start times and to rank the overall window. Penalises heat, cold,
 * rain, wind and darkness.
 */
export function hourPenalty(h: HourlyPoint): number {
  let p = 0;
  const feels = h.apparentTemperature;
  if (feels > 18) p += (feels - 18) * 1.5; // hot
  else if (feels < 5) p += (5 - feels) * 1.2; // cold
  p += h.precipitationProbability / 20;
  p += h.precipitation * 4;
  if (h.windspeed > 20) p += (h.windspeed - 20) / 5;
  if (!h.isDay) p += 12; // hiking in the dark is a big deal
  return p;
}

function windowScore(hours: HourlyPoint[]): number {
  if (!hours.length) return Infinity;
  return mean(hours.map(hourPenalty));
}

export interface BestStart {
  /** "HH:MM" local start time. */
  time: string;
  startIso: string;
  score: number;
  summary: WindowSummary;
}

/**
 * Scan candidate start times across the planned day and return the one with the
 * gentlest conditions for a trip of `durationMin`. Keeps the whole outing within
 * daylight when the day is long enough; otherwise falls back to any start.
 */
export function suggestBestStart(
  forecast: TripForecast,
  date: string,
  durationMin: number
): BestStart | null {
  const day = forecast.days.find((d) => d.date === date) ?? forecast.days[0];
  const dayHours = forecast.hours.filter((h) => h.time.startsWith(date));
  if (dayHours.length < 2) return null;

  const durMs = Math.max(60, durationMin) * 60_000;
  const sunriseMs = day ? parseLocal(day.sunrise) : NaN;
  const sunsetMs = day ? parseLocal(day.sunset) : NaN;

  let best: BestStart | null = null;
  for (const h of dayHours) {
    const startMs = parseLocal(h.time);
    const endMs = startMs + durMs;
    // Prefer daylight starts/finishes, but don't exclude everything if the
    // route can't fit inside daylight.
    const fitsDaylight =
      Number.isNaN(sunriseMs) ||
      Number.isNaN(sunsetMs) ||
      (startMs >= sunriseMs - 30 * 60_000 && endMs <= sunsetMs + 30 * 60_000);
    if (!fitsDaylight) continue;
    const window = sliceWindow(forecast, h.time, durationMin);
    if (window.length < 2) continue;
    const score = windowScore(window);
    if (!best || score < best.score) {
      const summary = summarizeWindow(window);
      if (summary) best = { time: localTimeLabel(h.time), startIso: h.time, score, summary };
    }
  }

  // Nothing fit inside daylight → just pick the gentlest window of the day.
  if (!best) {
    for (const h of dayHours) {
      const window = sliceWindow(forecast, h.time, durationMin);
      if (window.length < 2) continue;
      const score = windowScore(window);
      if (!best || score < best.score) {
        const summary = summarizeWindow(window);
        if (summary) best = { time: localTimeLabel(h.time), startIso: h.time, score, summary };
      }
    }
  }
  return best;
}

/** "HH:MM" to start at instead, when that hour is clearly gentler than the one chosen. */
export function betterStart(forecast: TripForecast, date: string, time: string, durationMin: number): string | null {
  const best = suggestBestStart(forecast, date, durationMin);
  const now = windowScore(sliceWindow(forecast, `${date}T${time}`, durationMin));
  return best && Number.isFinite(now) && now - best.score >= 3 && best.time !== time ? best.time : null;
}

/**
 * Turn a window summary (plus context) into a short, prioritised list of
 * plain-language recommendations.
 */
export function buildRecommendations(opts: {
  summary: WindowSummary;
  day?: DayInfo;
  date: string;
  lat: number;
  startIso: string;
  durationMin: number;
  best?: BestStart | null;
  /** Dogs coming along: they suffer heat far earlier than people. */
  dogs?: number;
}): Recommendation[] {
  const { summary, day, date, lat, startIso, durationMin, best, dogs = 0 } = opts;
  const recs: Recommendation[] = [];
  const startMs = parseLocal(startIso);
  const endMs = startMs + durationMin * 60_000;

  // Heat / cold (use feels-like).
  if (summary.apparentMax >= 32) {
    recs.push({
      level: "danger",
      text: tx(
        `Dangerous heat — feels like ${Math.round(summary.apparentMax)}°C. Start at first light, carry extra water, and consider postponing the midday hours.`,
        `Calor peligroso: sensación de ${Math.round(summary.apparentMax)} °C. Sal al amanecer, lleva agua de sobra y evita las horas centrales.`,
      ),
    });
  } else if (summary.apparentMax >= 27) {
    recs.push({
      level: "warn",
      text: tx(
        `Hot going — feels like up to ${Math.round(summary.apparentMax)}°C. An earlier start and plenty of water will make it far more pleasant.`,
        `Hará calor: sensación de hasta ${Math.round(summary.apparentMax)} °C. Salir antes y llevar mucha agua lo hará mucho más llevadero.`,
      ),
    });
  }
  // Dogs: heatstroke risk starts around 25 °C in the sun, and hot ground
  // (tarmac, rock, metal walkways) burns paws well before that feels hot to us.
  if (dogs > 0 && summary.tempMax >= 28) {
    recs.push({
      level: "danger",
      text: tx(
        `Too hot for the dogs (up to ${Math.round(summary.tempMax)}°C): heatstroke risk. Go at first light or pick a shady route by water, carry water for them and avoid hot ground.`,
        `Demasiado calor para los perros (hasta ${Math.round(summary.tempMax)} °C): riesgo de golpe de calor. Sal al amanecer o elige ruta con sombra y agua, lleva agua para ellos y evita suelo caliente.`,
      ),
    });
  } else if (dogs > 0 && summary.tempMax >= 24) {
    recs.push({
      level: "warn",
      text: tx(
        `Warm for the dogs (up to ${Math.round(summary.tempMax)}°C): bring water for them, rest in the shade and watch for hot rock or metal walkways.`,
        `Calor para los perros (hasta ${Math.round(summary.tempMax)} °C): lleva agua para ellos, para a la sombra y ojo con la roca o las pasarelas metálicas calientes.`,
      ),
    });
  }
  if (summary.apparentMin <= -5) {
    recs.push({
      level: "danger",
      text: tx(
        `Bitterly cold — feels like ${Math.round(summary.apparentMin)}°C. Insulating layers, gloves and a hat are essential.`,
        `Mucho frío: sensación de ${Math.round(summary.apparentMin)} °C. Imprescindibles capas de abrigo, guantes y gorro.`,
      ),
    });
  } else if (summary.apparentMin <= 2) {
    recs.push({
      level: "warn",
      text: tx(
        `Near-freezing at times (feels like ${Math.round(summary.apparentMin)}°C). Dress in warm layers and watch for ice underfoot.`,
        `Cerca de cero a ratos (sensación de ${Math.round(summary.apparentMin)} °C). Abrígate por capas y ojo con el hielo.`,
      ),
    });
  }

  // Rain.
  if (summary.precipProbMax >= 70 || summary.precipTotal >= 4) {
    recs.push({
      level: "warn",
      text: tx(
        "Rain likely: expect mud and slippery rocks.",
        "Probable lluvia: habrá barro y piedras resbaladizas.",
      ),
    });
  } else if (summary.precipProbMax >= 40) {
    recs.push({
      level: "info",
      text: tx(
        `A chance of showers (up to ${summary.precipProbMax}%). Worth carrying a light rain layer just in case.`,
        `Posibles chubascos (hasta un ${summary.precipProbMax} %). Conviene llevar un impermeable ligero por si acaso.`,
      ),
    });
  }

  // Wind.
  if (summary.windMax >= 45) {
    recs.push({
      level: "danger",
      text: tx(
        `Very strong winds (gusts to ${summary.windMax} km/h). Exposed ridges and summits will be hazardous.`,
        `Viento muy fuerte (rachas de ${summary.windMax} km/h). Crestas y cumbres expuestas serán peligrosas.`,
      ),
    });
  } else if (summary.windMax >= 28) {
    recs.push({
      level: "warn",
      text: tx(
        `Breezy (up to ${summary.windMax} km/h) — it'll feel colder on exposed sections, so bring a windproof layer.`,
        `Viento (hasta ${summary.windMax} km/h): en zonas expuestas se notará más frío, lleva cortavientos.`,
      ),
    });
  }

  // Thunderstorms get a hard call-out.
  if (summary.codes.some((c) => c >= 95)) {
    recs.push({
      level: "danger",
      text: tx(
        "Thunderstorms in the forecast — avoid exposed ground and summits, and have a bail-out plan.",
        "Hay tormentas previstas: evita zonas expuestas y cumbres, y ten un plan para volver.",
      ),
    });
  }

  // Daylight.
  if (day) {
    const sunrise = parseLocal(day.sunrise);
    const sunset = parseLocal(day.sunset);
    if (endMs > sunset) {
      const overMin = Math.round((endMs - sunset) / 60_000);
      recs.push({
        level: "warn",
        text: tx(
        `You'd finish about ${overMin} min after sunset (${localTimeLabel(day.sunset)}). Start earlier or pack a headlamp.`,
        `Terminarías unos ${overMin} min después de la puesta de sol (${localTimeLabel(day.sunset)}). Sal antes o lleva frontal.`,
      ),
      });
    } else if (startMs < sunrise) {
      recs.push({
        level: "info",
        text: tx(
        `You'd set off before sunrise (${localTimeLabel(day.sunrise)}) — bring a headlamp for the first stretch.`,
        `Saldrías antes del amanecer (${localTimeLabel(day.sunrise)}): lleva frontal para el primer tramo.`,
      ),
      });
    } else if (summary.allDaylight) {
      recs.push({
        level: "good",
        text: tx(
        `The whole trip falls within daylight (sunrise ${localTimeLabel(day.sunrise)}, sunset ${localTimeLabel(day.sunset)}).`,
        `Toda la ruta es de día (amanece a las ${localTimeLabel(day.sunrise)}, anochece a las ${localTimeLabel(day.sunset)}).`,
      ),
      });
    }
  }

  // Variation.
  if (summary.highVariation) {
    recs.push({
      level: "info",
      text: tx(
        "Conditions shift noticeably during the trip — check the hour-by-hour breakdown below.",
        "El tiempo cambia bastante durante la ruta: mira el detalle hora a hora abajo.",
      ),
    });
  }

  // Better start time available?
  if (best) {
    const chosenScore = windowScore(summary.hours);
    const startHHMM = localTimeLabel(startIso);
    if (best.time !== startHHMM && best.score < chosenScore - 0.75) {
      recs.push({
        level: "info",
        text: tx(
        `Conditions look noticeably kinder starting around ${best.time} — feels like ${Math.round(best.summary.apparentAvg)}°C with ${best.summary.precipProbMax}% rain chance over that window.`,
        `Saliendo hacia las ${best.time} el tiempo es bastante mejor: sensación de ${Math.round(best.summary.apparentAvg)} °C y ${best.summary.precipProbMax} % de probabilidad de lluvia.`,
      ),
      });
    }
  }

  // Seasonal wisdom (always last, as gentle context).
  recs.push({ level: "info", text: seasonalTip(seasonFor(date, lat)) });

  // If nothing concerning came up, lead with reassurance.
  const hasConcern = recs.some((r) => r.level === "warn" || r.level === "danger");
  if (!hasConcern) {
    recs.unshift({
      level: "good",
      text: tx(
        `Great conditions for it — around ${Math.round(summary.apparentAvg)}°C and ${weatherDescription(summary.dominantCode).toLowerCase()} across the trip.`,
        `Buen tiempo para ir: unos ${Math.round(summary.apparentAvg)} °C y ${weatherDescription(summary.dominantCode).toLowerCase()} durante la ruta.`,
      ),
    });
  }

  return recs;
}

/** Highest chance of rain (%) over the next `hours`, and when. Null if unknown. */
export async function getRainOutlook(
  lat: number,
  lng: number,
  hours: number,
): Promise<{ maxProb: number; atIso: string } | null> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=precipitation_probability&forecast_hours=${Math.max(1, Math.min(24, Math.ceil(hours)))}&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      hourly?: { time?: string[]; precipitation_probability?: (number | null)[] };
    };
    const times = data.hourly?.time ?? [];
    const probs = data.hourly?.precipitation_probability ?? [];
    let best: { maxProb: number; atIso: string } | null = null;
    probs.forEach((p, i) => {
      if (p != null && (!best || p > best.maxProb)) best = { maxProb: p, atIso: times[i] ?? "" };
    });
    return best;
  } catch {
    return null;
  }
}
