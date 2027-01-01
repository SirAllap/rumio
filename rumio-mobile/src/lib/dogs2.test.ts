import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-file-system", () => {
  const store = new Map<string, string>();
  return {
    Paths: { document: { uri: "file:///doc" } },
    File: class {
      name: string;
      constructor(_d: unknown, name: string) {
        this.name = name;
      }
      get exists() {
        return store.has(this.name);
      }
      create() {}
      write(s: string) {
        store.set(this.name, s);
      }
      textSync() {
        return store.get(this.name) ?? "";
      }
      async text() {
        return store.get(this.name) ?? "";
      }
      delete() {
        store.delete(this.name);
      }
    },
  };
});

import { _resetDiaryCache, comfortHint, dogStats, listDiary, suggestComfortKm, updateEntry, upsertEntry, type DiaryEntry } from "./dogDiary";
import { dogCardBadge, dogFilterCount, dogQuery, isHotDay } from "./dogFilters";
import { ageLabel, kmOnTrack, reportSpots, sortReports } from "./dogReports";
import { newDog } from "./dogs";
import { serverDogInfo, type DogSummary } from "./dogsOnRoute";
import { setLanguage } from "./i18n";
import { clearLost, loadLost, lostNotice, parseLost, saveLost } from "./lostDog";
import type { DogReport } from "./types";

beforeEach(() => setLanguage("es"));

describe("Explore dog filters", () => {
  it("'apta hoy' in a hot July, processionary-free: allowed, no warnings, water", () => {
    const q = dogQuery({ dogs_today: true, search: "x" }, new Date(2026, 6, 10));
    expect(q).toEqual({ search: "x", dogs_allowed: true, dogs_no_alerts: true, dogs_water: true });
  });
  it("'apta hoy' in March: no pine woods, and water only if it's measured hot", () => {
    expect(dogQuery({ dogs_today: true }, new Date(2026, 2, 10))).toEqual({ dogs_allowed: true, dogs_no_alerts: true, dogs_no_pine: true });
    expect(dogQuery({ dogs_today: true, dogs_hot: true }, new Date(2026, 2, 10)).dogs_water).toBe(true);
    expect(dogQuery({ dogs_today: true, dogs_hot: false }, new Date(2026, 6, 10)).dogs_water).toBeUndefined();
  });
  it("plain filters pass through; app-only keys never reach the API", () => {
    const q = dogQuery({ dogs_shade: true, dogs_no_blockers: true, dogs_water: false, dogs_hot: true });
    expect(q).toEqual({ dogs_shade: true, dogs_no_blockers: true });
    expect(dogFilterCount({ dogs_shade: true, dogs_today: true })).toBe(2);
  });
  it("hot day by temperature or month", () => {
    expect(isHotDay(new Date(2026, 0, 1), 26)).toBe(true);
    expect(isHotDay(new Date(2026, 7, 1), 18)).toBe(false);
    expect(isHotDay(new Date(2026, 7, 1))).toBe(true);
  });
  it("card badge", () => {
    expect(dogCardBadge(null)).toBeNull();
    expect(dogCardBadge({ water: true, shade: true, blockers: 0, banned: false, pasture: false, pine: false })).toEqual({ icon: "paw-outline", text: "Agua, sombra", good: true });
    expect(dogCardBadge({ water: false, shade: false, blockers: 2, banned: false, pasture: true, pine: false })).toEqual({ icon: "paw-outline", text: "2 pasos canadienses", good: false });
    expect(dogCardBadge({ water: true, shade: false, blockers: 0, banned: true, pasture: false, pine: false })?.text).toBe("Sin perros");
  });
});

describe("server dog info", () => {
  it("condenses the summary", () => {
    const d: DogSummary = {
      water: { points: [1.2, 3.4], river: [[0, 0.8]], longestDry: [3.4, 7.0] },
      watch: [],
      spots: [
        { kind: "cattleGrid", fromM: 500, toM: 500 },
        { kind: "stile", fromM: 900, toM: 900 },
        { kind: "cliff", fromM: 1000, toM: 1300 },
        { kind: "road", fromM: 2000, toM: 2100 },
      ],
      rules: [{ kind: "dogNo", fromKm: 1, toKm: 2 }],
      terrain: { pine: true },
      area: { name: "Sierra de las Nieves", national: true },
      empty: false,
    };
    expect(serverDogInfo(d, false)).toEqual({
      water_km: [1.2, 3.4],
      river_km: 0.8,
      longest_dry_km: 3.6,
      shade: true,
      pine: true,
      pasture: true,
      carry: 2,
      cliffs: 1,
      roads: 1,
      banned: false,
      dog_no: true,
      area: "Sierra de las Nieves",
    });
  });
});

const rep = (id: number, kind: DogReport["kind"], daysAgo: number, km: number | null = null): DogReport => ({
  id,
  user: "ana",
  kind,
  kind_label: kind,
  note: "",
  km,
  created_at: new Date(Date.UTC(2026, 11, 10 - daysAgo, 10)).toISOString(),
});

describe("walkers' dog reports", () => {
  const now = new Date(Date.UTC(2026, 11, 10, 12));
  it("drops expired ones and puts warnings first", () => {
    const list = [rep(1, "water_ok", 1), rep(2, "hunting", 3), rep(3, "processionary", 5), rep(4, "livestock", 2)];
    expect(sortReports(list, now).map((r) => r.id)).toEqual([4, 3, 1]);
  });
  it("spots with a km for warnings while walking", () => {
    const list = [rep(1, "poison", 1, 3.2), rep(2, "water_ok", 1, 1), rep(3, "guard_dogs", 2, 1.5)];
    expect(reportSpots(list, now).map((s) => s.km)).toEqual([1.5, 3.2]);
  });
  it("age label", () => {
    expect(ageLabel(new Date(2026, 11, 10, 8).toISOString(), new Date(2026, 11, 10, 20))).toBe("hoy");
    expect(ageLabel(new Date(2026, 11, 9, 8).toISOString(), new Date(2026, 11, 10, 20))).toBe("ayer");
    expect(ageLabel(new Date(2026, 11, 6, 8).toISOString(), new Date(2026, 11, 10, 20))).toBe("hace 4 días");
  });
  it("km on the track only when you're on it", () => {
    const track = [
      { latitude: 37, longitude: -5.4 },
      { latitude: 37, longitude: -5.38 },
    ];
    expect(kmOnTrack({ latitude: 37.0003, longitude: -5.39 }, track)).toBeCloseTo(0.9, 1);
    expect(kmOnTrack({ latitude: 37.01, longitude: -5.39 }, track)).toBeNull();
  });
});

describe("lost dog", () => {
  it("builds a notice with name, place, link and phone", () => {
    const dog = { ...newDog(0), name: "Luna", breed: "Podenco", weightKg: 18 };
    const text = lostNotice(
      { dogId: dog.id, lastSeen: { lat: 36.7601, lng: -5.3652, at: new Date(2026, 11, 10, 11, 5).getTime() }, route: "Garganta Verde", phone: "600 000 000", marks: "Collar rojo", done: [] },
      dog,
      new Date(2026, 11, 10, 12),
    );
    expect(text).toContain("PERRO PERDIDO: LUNA");
    expect(text).toContain("Podenco, 18 kg");
    expect(text).toContain("Collar rojo");
    expect(text).toContain("hoy a las 11:05 en la ruta «Garganta Verde»");
    expect(text).toContain("https://maps.google.com/?q=36.76010,-5.36520");
    expect(text).toContain("📞 600 000 000");
  });
  it("persists and clears but keeps the phone", () => {
    saveLost({ dogId: "a", phone: "611", done: ["stay"], lastSeen: { lat: 1, lng: 2, at: 3 } });
    expect(loadLost()?.done).toEqual(["stay"]);
    clearLost();
    expect(loadLost()).toEqual({ phone: "611", done: [], dogId: undefined, lastSeen: undefined, car: undefined, route: undefined, marks: undefined, startedAt: undefined });
    expect(parseLost("x")).toBeNull();
  });
});

const entry = (id: string, km: number, state: DiaryEntry["state"], dogIds = ["a", "b"]): DiaryEntry => ({
  id,
  date: `2026-11-${id.padStart(2, "0")}T09:00:00Z`,
  routeName: `R${id}`,
  km,
  climbM: 300,
  durationMin: 120,
  dogIds,
  state,
  note: "",
});

describe("dog diary", () => {
  it("stats per dog", () => {
    const list = [entry("1", 8, { a: "ok" }), entry("2", 12, { a: "tired", b: "ok" }), entry("3", 5, {}, ["b"])];
    expect(dogStats(list, "a")).toEqual({ outings: 2, km: 20, climbM: 600, avgKm: 10, longestKm: 12, tired: 1, limp: 0 });
    expect(dogStats(list, "b").outings).toBe(3);
  });
  it("comfortable distance: longest fine, under the shortest bad one", () => {
    expect(suggestComfortKm([entry("1", 8, { a: "ok" }), entry("2", 12, { a: "ok" })], "a")).toBeNull();
    const list = [entry("1", 8, { a: "ok" }), entry("2", 10, { a: "ok" }), entry("3", 11, { a: "ok" }), entry("4", 12, { a: "limp" })];
    expect(suggestComfortKm(list, "a")).toBe(11);
    expect(suggestComfortKm([...list, entry("6", 9, { a: "tired" })], "a")).toBe(8);
    const dog = { ...newDog(0), id: "a", name: "Toby", comfortKm: 15 };
    expect(comfortHint(dog, list)?.text).toBe("Por sus salidas, Toby va cómodo hasta unos 11 km (tienes puestos 15 km).");
    expect(comfortHint({ ...dog, comfortKm: 10.5 }, list)).toBeNull();
  });
  it("one entry per outing; updates persist", () => {
    _resetDiaryCache();
    upsertEntry(entry("5", 7, {}));
    upsertEntry(entry("5", 7.4, {}));
    updateEntry("5", { note: "Mucho calor", state: { a: "tired" } });
    _resetDiaryCache();
    const l = listDiary();
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ km: 7.4, note: "Mucho calor", state: { a: "tired" } });
  });
});
