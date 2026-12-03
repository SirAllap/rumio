/**
 * Local reminders for a planned day out (no server needed):
 *  - the evening before (20:00): when to leave, when you'll finish, and a
 *    warning if that's too late to eat in a restaurant;
 *  - at the planned finish time: the best place open then (from Google's
 *    opening hours, already known when you plan), tap to see all.
 * Planning the same route again replaces its reminders.
 */

import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { readCache, writeCache } from "./apiCache";
import { buildSuggestions, type Suggestion } from "./afterRoute";
import { clock, type DayPlan } from "./dayPlan";
import { dogNames } from "./dogs";
import { dogCheckText } from "./petCare";
import { getPrefs } from "./prefs";
import { cachedSearch, PLACES_ENABLED, searchAround, vetsNear } from "./places";

const idsKey = (routeId: string | number) => `plan:alerts:${routeId}`;

export interface AlertTimes {
  eve?: Date;
  end?: Date;
}

/** When the reminders go off (only those still in the future). */
export function alertTimes(plan: DayPlan, now = new Date()): AlertTimes {
  const eve = new Date(plan.start);
  eve.setDate(eve.getDate() - 1);
  eve.setHours(20, 0, 0, 0);
  return {
    eve: eve > now ? eve : undefined,
    end: plan.end > now ? plan.end : undefined,
  };
}

/** Body of the evening-before reminder. */
export function eveText(plan: DayPlan, routeName: string, leave?: Date): { title: string; body: string } {
  const parts = [
    leave ? `Sal a las ${clock(leave)}` : null,
    `empiezas a las ${clock(plan.start)} y terminas hacia las ${clock(plan.end)}`,
  ].filter(Boolean) as string[];
  let body = parts.join("; ") + ".";
  body = body.charAt(0).toUpperCase() + body.slice(1);
  const late = plan.notes.find((n) => n.kind === "lunchLate" || n.kind === "lunchOnTrail" || n.kind === "lunchTight");
  if (late?.kind === "lunchOnTrail") body += " Coméis en ruta: llevad comida.";
  else if (late?.kind === "lunchLate") body += " Tarde para comer en restaurante: llevad comida.";
  else if (late?.kind === "lunchTight") body += " Vais justos para comer: reservad.";
  if (plan.notes.some((n) => n.kind === "dark")) body += " ¡Ojo! Terminaríais de noche.";
  return { title: `Mañana: ${routeName}`, body };
}

/** Body of the finish-time reminder from the best suggestion. */
export function endText(best: Suggestion | undefined, count: number): { title: string; body: string } {
  if (!best) {
    return {
      title: "¿Y ahora qué?",
      body: "A esta hora no hay nada abierto cerca de lo que buscaste. Toca para ver lo que abre más tarde.",
    };
  }
  const p = best.place;
  const how = best.walk ? `a ${best.travelMin} min andando` : `a ${best.travelMin} min en coche`;
  const rating = p.rating != null ? ` (★ ${p.rating.toFixed(1).replace(".", ",")})` : "";
  const more = count > 1 ? ` y ${count - 1} sitio${count > 2 ? "s" : ""} más` : "";
  return { title: "¿Y ahora qué?", body: `${p.name}${rating}, ${how}, abierto${more}. Toca para verlos.` };
}

async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.DEFAULT,
    }).catch(() => undefined);
  }
  const cur = await Notifications.getPermissionsAsync();
  if (cur.status === "granted") return true;
  return (await Notifications.requestPermissionsAsync()).status === "granted";
}

export async function cancelPlanAlerts(routeId: string | number): Promise<void> {
  const ids = readCache<string[]>(idsKey(routeId)) ?? [];
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined)));
  writeCache(idsKey(routeId), []);
}

/** Planned reminders for a route, if any (to show "avisos puestos"). */
export function hasPlanAlerts(routeId: string | number): boolean {
  return (readCache<string[]>(idsKey(routeId)) ?? []).length > 0;
}

/**
 * Schedule (or replace) the reminders for this plan. Returns the times set,
 * or null without permission.
 */
export async function schedulePlanAlerts(opts: {
  routeId: string | number;
  routeName: string;
  plan: DayPlan;
  end: { lat: number; lng: number };
  leave?: Date;
}): Promise<AlertTimes | null> {
  if (!(await ensurePermission())) return null;
  await cancelPlanAlerts(opts.routeId);
  const times = alertTimes(opts.plan);
  const ids: string[] = [];
  if (times.eve) {
    const eve = eveText(opts.plan, opts.routeName, opts.leave);
    const title = eve.title;
    const p = getPrefs();
    const body =
      p.dogs > 0 ? `${eve.body} 🐾 Agua, cuenco y botiquín para ${dogNames(p.dogsInfo, p.dogs)}.` : eve.body;
    ids.push(
      await Notifications.scheduleNotificationAsync({
        content: { title, body, data: { type: "route", route_id: opts.routeId } },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: times.eve },
      }),
    );
  }
  if (times.end) {
    let best: Suggestion | undefined;
    let count = 0;
    if (PLACES_ENABLED) {
      // Opening hours come for the next 7 days, so this is right for that day.
      const r = await searchAround(opts.end.lat, opts.end.lng, 30).catch(() => null);
      if (r) {
        const list = buildSuggestions(r.places, {
          origin: opts.end,
          readyAt: opts.plan.end,
          driveMin: r.driveMin,
          maxDriveMin: 30,
          withDogs: getPrefs().dogs > 0,
        }).filter((s) => s.open.kind === "open");
        best = list[0];
        count = list.length;
      }
    }
    const { title, body } = endText(best, count);
    ids.push(
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data: { type: "after", lat: opts.end.lat, lng: opts.end.lng, name: opts.routeName },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: times.end },
      }),
    );
  }
  // The dogs: a check-over reminder 30 min after the finish, and the vets
  // around saved now so they're there with no signal.
  const prefs = getPrefs();
  if (prefs.dogs > 0) {
    if (times.end) {
      const { title, body } = dogCheckText(opts.plan.end, prefs.dogsInfo, prefs.dogs);
      ids.push(
        await Notifications.scheduleNotificationAsync({
          content: { title, body },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(times.end.getTime() + 30 * 60_000) },
        }),
      );
    }
    if (PLACES_ENABLED) void vetsNear(opts.end.lat, opts.end.lng).catch(() => undefined);
  }
  writeCache(idsKey(opts.routeId), ids);
  return times;
}

/**
 * Just finished the walk (phone in the pocket): a notification with the best
 * place open right now around `spot`. Uses the search saved at the start if
 * there's no signal at the end.
 */
export async function notifyArrival(spot: { lat: number; lng: number }, routeName: string): Promise<void> {
  if (!PLACES_ENABLED) return;
  const r =
    (await searchAround(spot.lat, spot.lng, 30).catch(() => null)) ?? cachedSearch(spot.lat, spot.lng, 30) ?? null;
  if (!r) return;
  const list = buildSuggestions(r.places, {
    origin: spot,
    readyAt: new Date(),
    driveMin: r.driveMin,
    maxDriveMin: 30,
    withDogs: getPrefs().dogs > 0,
  }).filter((x) => x.open.kind === "open");
  const { title, body } = endText(list[0], list.length);
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: true, data: { type: "after", lat: spot.lat, lng: spot.lng, name: routeName } },
    trigger: null,
  });
}

/** After finishing with the dogs: a check-over reminder in 20 minutes. */
export async function notifyDogCheck(): Promise<void> {
  const p = getPrefs();
  if (p.dogs <= 0) return;
  const { title, body } = dogCheckText(new Date(), p.dogsInfo, p.dogs);
  await Notifications.scheduleNotificationAsync({
    content: { title, body },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 20 * 60 },
  }).catch(() => undefined);
}
