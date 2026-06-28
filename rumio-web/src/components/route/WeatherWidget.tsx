import { Cloud, Wind } from "lucide-react";

import { type CurrentWeather, weatherDescription } from "@/lib/weather";

export function WeatherWidget({ weather }: { weather: CurrentWeather | null }) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <div className="flex items-center gap-2 border-b bg-primary/5 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-primary">
        <Cloud className="h-4 w-4" /> Weather at the start
      </div>
      {weather ? (
        <div className="flex items-center gap-4 p-4">
          <div className="text-4xl font-bold tracking-tight">
            {Math.round(weather.temperature)}°C
          </div>
          <div className="text-sm text-muted-foreground">
            <div className="font-medium text-foreground">
              {weatherDescription(weather.weathercode)}
            </div>
            <div className="mt-0.5 flex items-center gap-1">
              <Wind className="h-3.5 w-3.5" /> {Math.round(weather.windspeed)} km/h wind
            </div>
          </div>
        </div>
      ) : (
        <div className="p-4 text-sm text-muted-foreground">
          Weather forecast unavailable for this location.
        </div>
      )}
    </div>
  );
}
