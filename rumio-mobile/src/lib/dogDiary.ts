/**
 * Each dog's diary: every outing (date, route, km, climb, time, temperature,
 * who came) with how they ended up and notes. Only on the phone.
 */
import { File, Paths } from "expo-file-system";

import type { Dog } from "./dogs";
import { tx } from "./i18n";

export type DogState = "ok" | "tired" | "limp";

export interface DiaryEntry {
  /** Stable key: the same outing never gets two entries. */
  id: string;
  /** ISO date-time of the start. */
  date: string;
  routeId?: number | string;
  routeName: string;
  km: number;
  climbM: number;
  durationMin: number;
  tempC?: number | null;
  dogIds: string[];
  state: Record<string, DogState>;
  note: string;
}

export const STATES: { value: DogState; icon: string; label: () => string }[] = [
  { value: "ok", icon: "😊", label: () => tx("Fine", "Bien") },
  { value: "tired", icon: "😮‍💨", label: () => tx("Tired", "Cansado") },
  { value: "limp", icon: "🦵", label: () => tx("Limped", "Cojeó") },
];

const FILE = "rumio-dog-diary.json";
const file = () => new File(Paths.document, FILE);
let cache: DiaryEntry[] | null = null;

function num(v: unknown, def = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : def;
}

export function parseDiary(raw: unknown): DiaryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: DiaryEntry[] = [];
  for (const x of raw) {
    if (!x || typeof x !== "object") continue;
    const e = x as Partial<DiaryEntry>;
    if (typeof e.id !== "string" || typeof e.date !== "string") continue;
    const state: Record<string, DogState> = {};
    for (const [k, v] of Object.entries(e.state ?? {})) if (v === "ok" || v === "tired" || v === "limp") state[k] = v;
    out.push({
      id: e.id,
      date: e.date,
      routeId: typeof e.routeId === "number" || typeof e.routeId === "string" ? e.routeId : undefined,
      routeName: typeof e.routeName === "string" ? e.routeName : "",
      km: num(e.km),
      climbM: num(e.climbM),
      durationMin: num(e.durationMin),
      tempC: typeof e.tempC === "number" ? e.tempC : null,
      dogIds: Array.isArray(e.dogIds) ? e.dogIds.filter((d): d is string => typeof d === "string") : [],
      state,
      note: typeof e.note === "string" ? e.note : "",
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export function listDiary(): DiaryEntry[] {
  if (cache) return cache;
  try {
    const f = file();
    cache = f.exists ? parseDiary(JSON.parse(f.textSync())) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function persist(list: DiaryEntry[]): void {
  cache = [...list].sort((a, b) => b.date.localeCompare(a.date));
  try {
    const f = file();
    f.create({ overwrite: true });
    f.write(JSON.stringify(cache));
  } catch {
    // Best effort.
  }
}

/** Add an outing, or update it if it's already there (same id). */
export function upsertEntry(e: DiaryEntry): DiaryEntry[] {
  const list = listDiary().filter((x) => x.id !== e.id);
  persist([e, ...list]);
  return listDiary();
}

export function updateEntry(id: string, patch: Partial<Omit<DiaryEntry, "id">>): DiaryEntry[] {
  persist(listDiary().map((x) => (x.id === id ? { ...x, ...patch } : x)));
  return listDiary();
}

export function deleteEntry(id: string): DiaryEntry[] {
  persist(listDiary().filter((x) => x.id !== id));
  return listDiary();
}

/** For tests. */
export function _resetDiaryCache(): void {
  cache = null;
}

export interface DogStats {
  outings: number;
  km: number;
  climbM: number;
  avgKm: number;
  longestKm: number;
  tired: number;
  limp: number;
}

export function dogStats(entries: DiaryEntry[], dogId: string): DogStats {
  const mine = entries.filter((e) => e.dogIds.includes(dogId));
  const km = mine.reduce((t, e) => t + e.km, 0);
  return {
    outings: mine.length,
    km: Math.round(km * 10) / 10,
    climbM: Math.round(mine.reduce((t, e) => t + e.climbM, 0)),
    avgKm: mine.length ? Math.round((km / mine.length) * 10) / 10 : 0,
    longestKm: Math.round(Math.max(0, ...mine.map((e) => e.km)) * 10) / 10,
    tired: mine.filter((e) => e.state[dogId] === "tired").length,
    limp: mine.filter((e) => e.state[dogId] === "limp").length,
  };
}

/**
 * A comfortable distance for this dog from their own outings: the longest they
 * finished fine (or the median if that's an outlier), never above the shortest
 * one where they ended tired or limping. Needs 3 outings with a state.
 */
export function suggestComfortKm(entries: DiaryEntry[], dogId: string): number | null {
  const rated = entries.filter((e) => e.dogIds.includes(dogId) && e.state[dogId] && e.km > 0);
  if (rated.length < 3) return null;
  const fine = rated.filter((e) => e.state[dogId] === "ok").map((e) => e.km).sort((a, b) => a - b);
  const bad = rated.filter((e) => e.state[dogId] !== "ok").map((e) => e.km);
  let km: number;
  if (fine.length) {
    const median = fine[Math.floor((fine.length - 1) / 2)];
    const top = fine[fine.length - 1];
    km = fine.length >= 3 ? top : Math.max(median, top * 0.9);
  } else {
    km = Math.min(...bad) * 0.75;
  }
  if (bad.length) km = Math.min(km, Math.min(...bad) * 0.9);
  return Math.max(2, Math.round(km * 2) / 2);
}

/** The line under a dog's stats: suggest updating their comfortable distance. */
export function comfortHint(dog: Dog, entries: DiaryEntry[]): { km: number; text: string } | null {
  const km = suggestComfortKm(entries, dog.id);
  if (km == null) return null;
  if (dog.comfortKm && Math.abs(dog.comfortKm - km) < 1) return null;
  const who = dog.name || tx("your dog", "tu perro");
  const n = (x: number) => String(x).replace(".", tx(".", ","));
  return {
    km,
    text: dog.comfortKm
      ? tx(`From their outings, ${who} is comfortable at about ${n(km)} km (you have ${n(dog.comfortKm)} km).`, `Por sus salidas, ${who} va cómodo hasta unos ${n(km)} km (tienes puestos ${n(dog.comfortKm)} km).`)
      : tx(`From their outings, ${who} is comfortable at about ${n(km)} km.`, `Por sus salidas, ${who} va cómodo hasta unos ${n(km)} km.`),
  };
}
