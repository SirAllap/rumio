"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Sparkles, WifiOff } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDuration } from "@/lib/utils";
import {
  buildRecommendations,
  FORECAST_MAX_DAYS,
  getTripForecast,
  localTimeLabel,
  sliceWindow,
  suggestBestStart,
  summarizeWindow,
  weatherDescription,
  weatherEmoji,
  type Recommendation,
  type TripForecast,
  type WindowSummary,
} from "@/lib/weather";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "2026-06-29" → "Mon 29" for compact per-day labels. */
function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[wd]} ${d}`;
}

const CACHE_PREFIX = "rumio:forecast:";
const FRESH_MS = 60 * 60 * 1000; // an hour

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function cacheKey(lat: number, lng: number, date: string): string {
  return `${CACHE_PREFIX}${lat.toFixed(3)}:${lng.toFixed(3)}:${date}`;
}

function readCache(key: string): TripForecast | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as TripForecast) : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, value: TripForecast): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full / disabled — non-fatal */
  }
}

const LEVEL_STYLES: Record<Recommendation["level"], string> = {
  good: "bg-emerald-500",
  info: "bg-sky-500",
  warn: "bg-amber-500",
  danger: "bg-red-500",
};

export function TripWeatherPlanner({
  lat,
  lng,
  durationMin,
}: {
  lat: number;
  lng: number;
  durationMin: number;
}) {
  const today = useMemo(() => new Date(), []);
  const minDate = isoDate(today);
  const maxDate = useMemo(
    () => isoDate(new Date(today.getTime() + FORECAST_MAX_DAYS * 86_400_000)),
    [today]
  );
  const [date, setDate] = useState(() =>
    isoDate(new Date(today.getTime() + 86_400_000))
  );
  const [time, setTime] = useState("09:00");

  const [forecast, setForecast] = useState<TripForecast | null>(null);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHourly, setShowHourly] = useState(false);

  const load = useCallback(
    async (d: string, isStale: () => boolean) => {
      const key = cacheKey(lat, lng, d);
      const cached = readCache(key);
      // Serve a fresh cache instantly without hitting the network (also lets a
      // previously-planned trip work fully offline).
      if (cached && Date.now() - cached.fetchedAt < FRESH_MS) {
        if (isStale()) return;
        setForecast(cached);
        setOffline(false);
        setError(null);
        return;
      }
      if (isStale()) return;
      setLoading(true);
      setError(null);
      const fresh = await getTripForecast(lat, lng, d, durationMin);
      // A newer date selection (or unmount) superseded this request — drop it
      // so we never display a forecast for the wrong day or set state after
      // unmount (#138).
      if (isStale()) return;
      if (fresh) {
        writeCache(key, fresh);
        setForecast(fresh);
        setOffline(false);
      } else if (cached) {
        // Network failed but we have a saved forecast — use it, flag offline.
        setForecast(cached);
        setOffline(true);
      } else {
        setForecast(null);
        setError("Couldn't load the forecast. Check your connection and retry.");
      }
      setLoading(false);
    },
    [lat, lng, durationMin]
  );

  useEffect(() => {
    let cancelled = false;
    void load(date, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [date, load]);

  const startIso = `${date}T${time}`;
  const day = forecast?.days.find((dd) => dd.date === date) ?? forecast?.days[0];

  const window = useMemo(
    () => (forecast ? sliceWindow(forecast, startIso, durationMin) : []),
    [forecast, startIso, durationMin]
  );
  const summary = summarizeWindow(window);
  const best = forecast ? suggestBestStart(forecast, date, durationMin) : null;
  const recommendations = summary
    ? buildRecommendations({ summary, day, date, lat, startIso, durationMin, best })
    : [];

  const endLabel = useMemo(() => {
    const [h, m] = time.split(":").map(Number);
    const totalMin = h * 60 + m + durationMin;
    const dayMin = 24 * 60;
    const dayOffset = Math.floor(totalMin / dayMin);
    const eh = Math.floor((totalMin % dayMin) / 60);
    const em = Math.round(totalMin % 60);
    const hhmm = `${String(eh).padStart(2, "0")}:${String(em).padStart(2, "0")}`;
    // A multi-day trip finishes on a later day — say so, otherwise "20:35"
    // reads as the same evening.
    return dayOffset > 0 ? `${hhmm} (+${dayOffset}d)` : hhmm;
  }, [time, durationMin]);

  // Group the trip window by calendar day so a multi-day outing gets a
  // readable per-day breakdown instead of a 130-cell hourly strip.
  const windowDays = useMemo(() => {
    const byDate = new Map<string, typeof window>();
    for (const h of window) {
      const d = h.time.slice(0, 10);
      const bucket = byDate.get(d);
      if (bucket) bucket.push(h);
      else byDate.set(d, [h]);
    }
    return Array.from(byDate.entries())
      .map(([d, hours]) => ({ date: d, summary: summarizeWindow(hours) }))
      .filter((x): x is { date: string; summary: WindowSummary } =>
        Boolean(x.summary)
      );
  }, [window]);
  const multiDay = windowDays.length > 1;

  return (
    <div className="rounded-lg border p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-medium">
        <CalendarClock className="h-4 w-4 text-primary" /> Plan ahead
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Pick a day and start time and we&apos;ll forecast the weather across the
        whole {formatDuration(durationMin)} trip.
      </p>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label htmlFor="trip-date">Date</Label>
          <Input
            id="trip-date"
            type="date"
            value={date}
            min={minDate}
            max={maxDate}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="trip-time">Start</Label>
          <Input
            id="trip-time"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </div>
      </div>

      <p className="mb-3 text-xs text-muted-foreground">
        Estimated finish around <span className="font-medium">{endLabel}</span>.
      </p>

      {offline && (
        <div className="mb-3 flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
          <WifiOff className="h-3.5 w-3.5" /> Showing a saved forecast (offline).
        </div>
      )}

      {loading && !summary && (
        <div className="py-6 text-center text-sm text-muted-foreground">
          Loading forecast…
        </div>
      )}

      {error && !summary && (
        <div className="py-2 text-sm text-muted-foreground">{error}</div>
      )}

      {summary && (
        <>
          {/* Average across the trip window */}
          <div className="mb-4 flex items-center gap-4 rounded-md bg-muted/50 p-3">
            <div className="text-3xl">{weatherEmoji(summary.dominantCode)}</div>
            <div>
              <div className="text-2xl font-bold">
                {Math.round(summary.tempAvg)}°C
                <span className="ml-1 text-sm font-normal text-muted-foreground">
                  avg · feels {Math.round(summary.apparentAvg)}°C
                </span>
              </div>
              <div className="text-sm text-muted-foreground">
                {weatherDescription(summary.dominantCode)} ·{" "}
                {Math.round(summary.tempMin)}–{Math.round(summary.tempMax)}°C
              </div>
              <div className="text-xs text-muted-foreground">
                Wind to {summary.windMax} km/h · {summary.precipProbMax}% rain
                {summary.precipTotal > 0 && ` · ~${summary.precipTotal}mm`}
              </div>
            </div>
          </div>

          {/* Best-time suggestion */}
          {best && (
            <div className="mb-4 flex items-start gap-2 rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div>
                <span className="font-medium">Best start today: {best.time}</span>
                <span className="text-muted-foreground">
                  {" "}
                  — feels like {Math.round(best.summary.apparentAvg)}°C,{" "}
                  {best.summary.precipProbMax}% rain over the trip.
                </span>
              </div>
            </div>
          )}

          {/* Recommendations */}
          {recommendations.length > 0 && (
            <ul className="mb-4 space-y-2">
              {recommendations.map((rec, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      LEVEL_STYLES[rec.level]
                    }`}
                    aria-hidden
                  />
                  <span className="text-muted-foreground">{rec.text}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Multi-day trips: a compact day-by-day breakdown of the window. */}
          {multiDay && (
            <div className="mb-2">
              <p className="mb-2 text-xs font-medium text-muted-foreground">
                Day by day across the trip:
              </p>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {windowDays.map((wd) => (
                  <div
                    key={wd.date}
                    className="flex min-w-[5rem] flex-col items-center rounded-md border px-2 py-1.5 text-center"
                  >
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {dayLabel(wd.date)}
                    </span>
                    <span className="text-lg leading-tight">
                      {weatherEmoji(wd.summary.dominantCode)}
                    </span>
                    <span className="text-sm font-medium">
                      {Math.round(wd.summary.tempMin)}–
                      {Math.round(wd.summary.tempMax)}°
                    </span>
                    <span className="text-[10px] text-sky-600 dark:text-sky-400">
                      {wd.summary.precipProbMax}% rain
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Single-day trips: hour-by-hour, surfaced automatically when
              conditions vary a lot. */}
          {!multiDay && window.length > 1 && (
            <div>
              {summary.highVariation ? (
                <p className="mb-2 text-xs font-medium text-amber-600 dark:text-amber-500">
                  Conditions change through the trip — here&apos;s the hour-by-hour:
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowHourly((v) => !v)}
                  className="mb-2 text-xs font-medium text-primary hover:underline"
                >
                  {showHourly ? "Hide" : "Show"} hour-by-hour
                </button>
              )}
              {(summary.highVariation || showHourly) && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {window.map((h) => (
                    <div
                      key={h.time}
                      className="flex min-w-[3.5rem] flex-col items-center rounded-md border px-2 py-1.5 text-center"
                    >
                      <span className="text-[11px] text-muted-foreground">
                        {localTimeLabel(h.time)}
                      </span>
                      <span className="text-lg leading-tight">
                        {weatherEmoji(h.weathercode)}
                      </span>
                      <span className="text-sm font-medium">
                        {Math.round(h.temperature)}°
                      </span>
                      <span className="text-[10px] text-sky-600 dark:text-sky-400">
                        {Math.round(h.precipitationProbability)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
