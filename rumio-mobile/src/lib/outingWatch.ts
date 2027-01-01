import * as Notifications from "expo-notifications";

import { loadApiCache, flushApiCache } from "./apiCache";
import { daysFor } from "./dayForecasts";
import { tx } from "./i18n";
import { daysUntil, getOutings, type Outing, startOf, upcoming, updateOuting } from "./outings";
import { dayPhrase, weatherLine } from "./pickForDay";
import { refreshEveWeather } from "./planAlerts";
import { loadPrefs } from "./prefs";
import { bestDay, type DayForecast, weatherScore } from "./weekend";

/** Beyond a week a forecast changes every day: telling you would be noise. */
const WATCH_DAYS = 7;
const BAD = 60;
const DROP = 20;

/** Bad now, and clearly worse than what you were counting on. */
export function worsened(before: DayForecast, now: DayForecast): boolean {
  const a = weatherScore(before);
  const b = weatherScore(now);
  const turned = weatherLine(now).tone === "warn" && weatherLine(before).tone !== "warn";
  return b < a && (turned || (b < BAD && a - b >= DROP));
}

/** Nobody wants the phone buzzing about Saturday at 3 in the morning. */
export const quietHours = (d: Date): boolean => d.getHours() < 8 || d.getHours() >= 22;

/** A clearly better day this week, if there is one. */
export function betterDay(days: DayForecast[] | undefined, day: DayForecast, now: Date): DayForecast | null {
  const top = weatherScore(day) < BAD ? bestDay(days, now, day.date) : null;
  return top && top.date !== day.date && weatherScore(top) >= weatherScore(day) + DROP ? top : null;
}

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function worseText(o: Pick<Outing, "date" | "route">, day: DayForecast, better: DayForecast | null, now: Date): { title: string; body: string } {
  const when = dayPhrase(o.date, now);
  const it = lower(weatherLine(day).text);
  const alt = better ? { name: dayPhrase(better.date, now), is: lower(weatherLine(better).text) } : null;
  return {
    title: tx(`The forecast for ${when} got worse`, `Empeora el tiempo para ${when}`),
    body:
      `${o.route.title}: ${it}.` +
      (alt ? tx(` Better ${alt.name}: ${alt.is}.`, ` Mejor ${alt.name}: ${alt.is}.`) : tx(" Tap to see the day.", " Toca para ver cómo queda el día.")),
  };
}

let running: Promise<void> | null = null;

/** Look at the forecast of what's planned and say so if it got worse. Never throws. */
export function checkOutings(now = new Date()): Promise<void> {
  running ??= check(now)
    .catch(() => undefined)
    .finally(() => {
      running = null;
    });
  return running;
}

async function check(now: Date): Promise<void> {
  const list = upcoming(getOutings(), now).filter(
    (o) => o.remind && o.route.start_point && daysUntil(o.date, now) <= WATCH_DAYS && startOf(o) > now,
  );
  if (!list.length) return;
  // Woken in the background there's no screen that has loaded these.
  await Promise.all([loadApiCache(), loadPrefs()]);
  const points = list.map((o) => {
    const [longitude, latitude] = o.route.start_point!.coordinates;
    return { latitude, longitude };
  });
  const forecasts = await daysFor(points);
  flushApiCache();
  for (const [i, o] of list.entries()) {
    const day = forecasts[i]?.find((d) => d.date === o.date);
    if (!day) continue;
    await refreshEveWeather(o.route.id, weatherLine(day).text);
    const before = o.forecast?.date === o.date ? o.forecast : null;
    if (before && worsened(before, day)) {
      if (quietHours(now) || (await Notifications.getPermissionsAsync()).status !== "granted") continue;
      await Notifications.scheduleNotificationAsync({
        content: { ...worseText(o, day, betterDay(forecasts[i], day, now), now), data: { type: "outing", outing_id: o.id } },
        trigger: null,
      });
      updateOuting(o.id, { forecast: day });
    } else if (!before || weatherScore(day) > weatherScore(before)) {
      // Small slips don't move it, or a slow decline would never be noticed.
      updateOuting(o.id, { forecast: day });
    }
  }
}
