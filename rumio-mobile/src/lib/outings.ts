import { File, Paths } from "expo-file-system";
import { useSyncExternalStore } from "react";

import { toCard } from "./offline";
import { fromIso, isoDay } from "./pickForDay";
import type { RouteListItem } from "./types";
import type { DayForecast } from "./weekend";

/**
 * Planned days out ("Salidas"): a route, a day, a time and what's already in
 * the backpack. Kept only on the phone, so it works with no signal and nobody
 * else can see when you're away from home.
 */

export interface Outing {
  id: string;
  /** YYYY-MM-DD and HH:MM (start walking), local time. */
  date: string;
  time: string;
  outAndBack: boolean;
  /** Wants the reminders (evening before, finish). */
  remind: boolean;
  /** What they were last set for: day, times and finish. */
  remindedFor?: string;
  route: RouteListItem;
  /** The forecast you're counting on: if it gets worse, we say so (lib/outingWatch.ts). */
  forecast?: DayForecast;
  /** Backpack items ticked off (see lib/packing.ts). */
  packed: string[];
  /** Things you added to the list yourself. */
  extra: string[];
  createdAt: number;
}

const file = () => new File(Paths.document, "outings.json");
const listeners = new Set<() => void>();
let memo: Outing[] | null = null;

export function parseOutings(raw: unknown): Outing[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (o): o is Outing =>
      !!o &&
      typeof o.id === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(o.date) &&
      /^\d{2}:\d{2}$/.test(o.time) &&
      typeof o.route?.id === "number" &&
      Array.isArray(o.packed) &&
      Array.isArray(o.extra),
  );
}

function all(): Outing[] {
  if (memo) return memo;
  try {
    const f = file();
    memo = f.exists ? parseOutings(JSON.parse(f.textSync() || "[]")) : [];
  } catch {
    memo = [];
  }
  return memo;
}

function save(next: Outing[]) {
  memo = next;
  try {
    const f = file();
    f.create({ overwrite: true });
    f.write(JSON.stringify(next));
  } catch {
    // Best-effort: it still holds until the app closes.
  }
  listeners.forEach((l) => l());
}

export const startOf = (o: Pick<Outing, "date" | "time">): Date => {
  const d = fromIso(o.date);
  const [h, m] = o.time.split(":").map(Number);
  d.setHours(h, m, 0, 0);
  return d;
};

/** From today on, soonest first. */
export function upcoming(list: Outing[], now: Date): Outing[] {
  const today = isoDay(now);
  return list.filter((o) => o.date >= today).sort((a, b) => startOf(a).getTime() - startOf(b).getTime());
}

export const daysUntil = (date: string, now: Date): number =>
  Math.round((fromIso(date).getTime() - fromIso(isoDay(now)).getTime()) / 86_400_000);

/** Plan a route. One outing per route: planning it again moves it, keeping the backpack. */
export function planOuting(route: RouteListItem, date: string, time: string, outAndBack: boolean, remind = true): Outing {
  const today = isoDay(new Date());
  const old = all().find((o) => o.route.id === route.id && o.date >= today);
  const next: Outing = {
    id: old?.id ?? `${route.id}-${Date.now().toString(36)}`,
    date,
    time,
    outAndBack,
    remind,
    remindedFor: old?.remindedFor,
    route: toCard(route),
    forecast: old?.forecast,
    packed: old?.packed ?? [],
    extra: old?.extra ?? [],
    createdAt: old?.createdAt ?? Date.now(),
  };
  save([...all().filter((o) => o.id !== next.id), next]);
  return next;
}

export function updateOuting(id: string, patch: Partial<Pick<Outing, "date" | "time" | "outAndBack" | "remind" | "remindedFor" | "packed" | "extra" | "forecast">>) {
  save(all().map((o) => (o.id === id ? { ...o, ...patch } : o)));
}

export function removeOuting(id: string) {
  save(all().filter((o) => o.id !== id));
}

/** Logging out: the next person on this phone shouldn't see your plans. */
export function clearOutings() {
  save([]);
}

/** All of them, past ones too. */
export const getOutings = (): Outing[] => all();

export function useOutings(): Outing[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    all,
    all,
  );
}
