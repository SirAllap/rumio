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

export function weatherDescription(code: number): string {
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
