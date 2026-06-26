import { Cloud, Wind } from "lucide-react";

import { type CurrentWeather, weatherDescription } from "@/lib/weather";

export function WeatherWidget({ weather }: { weather: CurrentWeather | null }) {
  if (!weather) {
    return (
      <div className="rounded-lg border p-4 text-sm text-muted-foreground">
        Weather unavailable.
      </div>
    );
  }
  return (
    <div className="rounded-lg border p-4">
      <div className="mb-2 flex items-center gap-2 text-sm font-medium">
        <Cloud className="h-4 w-4 text-primary" /> Current weather at the start
      </div>
      <div className="flex items-center gap-4">
        <div className="text-3xl font-bold">{Math.round(weather.temperature)}°C</div>
        <div className="text-sm text-muted-foreground">
          <div>{weatherDescription(weather.weathercode)}</div>
          <div className="flex items-center gap-1">
            <Wind className="h-3 w-3" /> {Math.round(weather.windspeed)} km/h
          </div>
        </div>
      </div>
    </div>
  );
}
