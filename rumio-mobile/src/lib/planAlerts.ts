/**
 * Local reminders for a planned day out (no server needed):
 *  - the evening before (20:00): when to leave, when you'll finish, and a
 *    warning if that's too late to eat in a restaurant;
 *  - at the planned finish time: the best place open then (from Google's
 *    opening hours, already known when you plan), tap to see all.
 * Planning the same route again replaces its reminders.
 */

import { File, Paths } from "expo-file-system";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { readCache } from "./apiCache";
import { buildSuggestions, type Suggestion } from "./afterRoute";
import { clock, type DayPlan } from "./dayPlan";
import { dogNames } from "./dogs";
import { dogCheckText } from "./petCare";
import { getPrefs } from "./prefs";
import { cachedSearch, PLACES_ENABLED, searchAround, vetsNear } from "./places";

/**
 * Ids of what's scheduled, per route, in their own file: losing them would
 * leave reminders nobody can cancel.
 */
const file = () => new File(Paths.document, "plan-alerts.json");
let memo: Record<string, string[]> | null = null;

function stored(): Record<string, string[]> {
  if (memo) return memo;
  try {
    const f = file();
    memo = f.exists ? (JSON.parse(f.textSync() || "{}") as Record<string, string[]>) : {};
  } catch {
    memo = {};
  }
  return memo;
}

const idsOf = (routeId: string | number): string[] =>
  // Until 1.9 they were kept in the API cache.
  stored()[String(routeId)] ?? readCache<string[]>(`plan:alerts:${routeId}`) ?? [];

function saveIds(routeId: string | number, ids: string[]) {
  memo = { ...stored(), [String(routeId)]: ids };
  try {
    const f = file();
    f.create({ overwrite: true });
    f.write(JSON.stringify(memo));
  } catch {
    /* best-effort */
  }
}

/** The evening reminder as set, so its forecast can be brought up to date. */
interface Eve {
  id: string;
  title: string;
  /** With WEATHER where the forecast goes. */
  body: string;
  weather?: string;
  at: number;
  data: Record<string, unknown>;
}
const WEATHER = "{weather}";
const eveFile = () => new File(Paths.document, "plan-eves.json");

function eves(): Record<string, Eve> {
  try {
    const f = eveFile();
    return f.exists ? (JSON.parse(f.textSync() || "{}") as Record<string, Eve>) : {};
  } catch {
    return {};
  }
}

function saveEve(routeId: string | number, eve: Eve | undefined) {
  const next = Object.fromEntries(Object.entries(eves()).filter(([k, e]) => k !== String(routeId) && e.at > Date.now()));
  if (eve) next[String(routeId)] = eve;
  try {
    const f = eveFile();
    f.create({ overwrite: true });
    f.write(JSON.stringify(next));
  } catch {
    /* best-effort */
  }
}

/** The reminder's text with this forecast in it (or without, if there's none). */
export const withWeather = (body: string, weather?: string): string =>
  weather
    ? body.replace(WEATHER, weather.charAt(0).toLowerCase() + weather.slice(1))
    : body.replace(` Previsión: ${WEATHER}.`, "");

/** Put the latest forecast in the evening reminder already set, if it changed. */
export async function refreshEveWeather(routeId: string | number, weather: string): Promise<void> {
  const eve = eves()[String(routeId)];
  if (!eve || eve.weather === weather || eve.at < Date.now() + 60_000 || !idsOf(routeId).includes(eve.id)) return;
  const id = await Notifications.scheduleNotificationAsync({
    content: { title: eve.title, body: withWeather(eve.body, weather), data: eve.data },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(eve.at) },
  });
  // Planned again or cancelled meanwhile: the new one wins. Otherwise swap them.
  const mine = idsOf(routeId).includes(eve.id);
  await Notifications.cancelScheduledNotificationAsync(mine ? eve.id : id).catch(() => undefined);
  if (!mine) return;
  saveIds(routeId, idsOf(routeId).map((x) => (x === eve.id ? id : x)));
  saveEve(routeId, { ...eve, id, weather });
}

// Scheduling waits for the network in the middle. Whoever comes last (a new
// time, or a cancel) wins, and the one under way undoes what it had set.
const turns = new Map<string, number>();
const takeTurn = (routeId: string | number): number => {
  const n = (turns.get(String(routeId)) ?? 0) + 1;
  turns.set(String(routeId), n);
  return n;
};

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
export function eveText(plan: DayPlan, routeName: string, leave?: Date, weather?: string): { title: string; body: string } {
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
  if (weather) body += ` Previsión: ${weather.charAt(0).toLowerCase()}${weather.slice(1)}.`;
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
  takeTurn(routeId);
  await dropIds(routeId);
}

async function dropIds(routeId: string | number): Promise<void> {
  const ids = idsOf(routeId);
  saveIds(routeId, []);
  saveEve(routeId, undefined);
  await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined)));
}

/** Logging out: no reminder of this account's plans may go off later. */
export async function cancelAllPlanAlerts(): Promise<void> {
  await Promise.all(Object.keys(stored()).map((id) => cancelPlanAlerts(id)));
}

/** Planned reminders for a route, if any (to show "avisos puestos"). */
export function hasPlanAlerts(routeId: string | number): boolean {
  return idsOf(routeId).length > 0;
}

/**
 * Schedule (or replace) the reminders for this plan. Returns the times set,
 * null without permission, or undefined if something newer replaced it.
 */
export async function schedulePlanAlerts(opts: {
  routeId: string | number;
  routeName: string;
  plan: DayPlan;
  end: { lat: number; lng: number };
  leave?: Date;
  /** Opens the planned outing instead of the route. */
  outingId?: string;
  /** "Lluvia 85 %, 10°": what the forecast says so far. */
  weather?: string;
}): Promise<AlertTimes | null | undefined> {
  const turn = takeTurn(opts.routeId);
  const current = () => turns.get(String(opts.routeId)) === turn;
  if (!(await ensurePermission())) return null;
  if (!current()) return undefined;
  await dropIds(opts.routeId);
  const times = alertTimes(opts.plan);
  const add = async (request: Notifications.NotificationRequestInput) => {
    if (!current()) return;
    const id = await Notifications.scheduleNotificationAsync(request);
    if (!current()) return void Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
    // From what's saved: the evening one may have been swapped for a fresher one.
    saveIds(opts.routeId, [...idsOf(opts.routeId), id]);
    return id;
  };
  if (times.eve) {
    const eve = eveText(opts.plan, opts.routeName, opts.leave, WEATHER);
    const title = eve.title;
    const p = getPrefs();
    const body =
      p.dogs > 0 ? `${eve.body} 🐾 Agua, cuenco y botiquín para ${dogNames(p.dogsInfo, p.dogs)}.` : eve.body;
    const data = opts.outingId ? { type: "outing", outing_id: opts.outingId } : { type: "route", route_id: opts.routeId };
    const id = await add({
      content: { title, body: withWeather(body, opts.weather), data },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: times.eve },
    });
    if (id) saveEve(opts.routeId, { id, title, body, weather: opts.weather, at: times.eve.getTime(), data });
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
    await add({
        content: {
          title,
          body,
          data: { type: "after", lat: opts.end.lat, lng: opts.end.lng, name: opts.routeName },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: times.end },
      });
  }
  // The dogs: a check-over reminder 30 min after the finish, and the vets
  // around saved now so they're there with no signal.
  const prefs = getPrefs();
  if (prefs.dogs > 0) {
    if (times.end) {
      const { title, body } = dogCheckText(opts.plan.end, prefs.dogsInfo, prefs.dogs);
      await add({
          content: { title, body },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(times.end.getTime() + 30 * 60_000) },
        });
    }
    if (PLACES_ENABLED) void vetsNear(opts.end.lat, opts.end.lng).catch(() => undefined);
  }
  return current() ? times : undefined;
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
