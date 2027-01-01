import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, string>());
vi.mock("expo-file-system", () => ({
  Paths: { document: { uri: "file:///doc" }, cache: { uri: "file:///cache" } },
  File: class {
    name: string;
    constructor(_d: unknown, name: string) {
      this.name = name;
    }
    get exists() {
      return disk.has(this.name);
    }
    create() {}
    write(s: string) {
      disk.set(this.name, s);
    }
    textSync() {
      return disk.get(this.name) ?? "";
    }
    async text() {
      return disk.get(this.name) ?? "";
    }
    delete() {
      disk.delete(this.name);
    }
  },
}));

import { formatRouteTime, recordedMinutes, routeMinutes } from "./format";
import { newDog } from "./dogs";
import { setLanguage } from "./i18n";
import { clearOutings, daysUntil, getOutings, parseOutings, planOuting, removeOuting, upcoming, updateOuting } from "./outings";
import { packingList, peopleWater } from "./packing";
import { dayName, dedupe, defaultDay, hasRealName, isoDay, matchesWants, nextDays, rankForDay } from "./pickForDay";
import { displayTitle } from "./routeText";
import type { RouteListItem } from "./types";
import type { DayForecast } from "./weekend";

const route = (o: Partial<RouteListItem> = {}): RouteListItem => ({
  id: 1,
  title: "Sendero del Río Majaceite",
  user: "x",
  activity_type: "hiking",
  difficulty: "easy",
  route_type: "out_and_back",
  tags: [],
  distance_km: 8,
  elevation_gain_m: 150,
  duration_min: 0,
  thumbnail: null,
  start_point: { type: "Point", coordinates: [-5.4, 36.7] } as RouteListItem["start_point"],
  likes_count: 0,
  rating_avg: null,
  rating_count: 0,
  dogs: null,
  created_at: "",
  ...o,
});
const day = (o: Partial<DayForecast> = {}): DayForecast => ({ date: "2026-10-10", code: 0, tMax: 20, tMin: 10, rainProb: 0, windMax: 10, ...o });
const opts = { dogs: 2, maxDriveMin: 120 };

beforeEach(() => {
  setLanguage("es");
  clearOutings();
});

describe("time", () => {
  it("doesn't trust the server's flat 4.5 km/h as a real time", () => {
    const grajas = route({ distance_km: 6.925, elevation_gain_m: 559, duration_min: 92 });
    expect(recordedMinutes(grajas)).toBe(0);
    expect(routeMinutes(grajas)).toBeGreaterThan(180);
    expect(formatRouteTime(grajas)).toMatch(/^≈/);
    expect(recordedMinutes(route({ distance_km: 7.4, duration_min: 150 }))).toBe(150);
  });
});

describe("picks", () => {
  it("leaves out what you can't or wouldn't do", () => {
    const ids = rankForDay(
      [
        { route: route({ id: 1 }), driveMin: 60 },
        { route: route({ id: 2, dogs: { water: true, shade: true, blockers: 0, banned: true, pasture: false, pine: false } }), driveMin: 60 },
        { route: route({ id: 3, activity_type: "cycling" }), driveMin: 60 },
        { route: route({ id: 4, title: "nax" }), driveMin: 60 },
        { route: route({ id: 5 }), driveMin: 150 },
        { route: route({ id: 6 }), driveMin: 60, done: true },
      ],
      opts,
    ).map((p) => p.route.id);
    expect(ids).toEqual([1]);
  });

  it("weather decides between two alike, and says so", () => {
    const [a, b] = rankForDay(
      [
        { route: route({ id: 1 }), driveMin: 60, day: day({ code: 61, rainProb: 90 }) },
        { route: route({ id: 2 }), driveMin: 60, day: day() },
      ],
      opts,
    );
    expect(a.route.id).toBe(2);
    expect(a.reasons[0]).toMatchObject({ text: "Sol, 20°", tone: "good" });
    expect(b.reasons[0]).toMatchObject({ text: "Lluvia 90 %, 20°", tone: "warn" });
  });

  it("your own pending routes come before a stranger's", () => {
    const list = rankForDay([{ route: route({ id: 1 }), driveMin: 60 }, { route: route({ id: 2 }), driveMin: 60, yours: true }], opts);
    expect(list[0].route.id).toBe(2);
  });

  it("with dogs, a clean walk beats your own with spots to carry them", () => {
    const hard = route({ id: 1, dogs: { water: false, shade: true, blockers: 3, banned: false, pasture: false, pine: false } });
    const list = [{ route: hard, driveMin: 60, yours: true }, { route: route({ id: 2 }), driveMin: 60 }];
    expect(rankForDay(list, opts)[0].route.id).toBe(2);
    expect(rankForDay(list, opts)[1].reasons.at(-1)?.text).toBe("Coger a los perros en 3 sitios");
    expect(rankForDay(list, { ...opts, dogs: 0 })[0].route.id).toBe(1);
  });

  it("not knowing the forecast doesn't beat a wet day everywhere", () => {
    const wet = day({ code: 61, rainProb: 90 });
    const list = rankForDay([{ route: route({ id: 9 }), driveMin: 80 }, { route: route({ id: 3, title: "Cerro del Hierro" }), driveMin: 60, day: wet }], opts);
    expect(list[0].route.id).toBe(3);
  });

  it("filters, twins and names", () => {
    expect(matchesWants(route(), ["water", "easy"])).toBe(true);
    expect(matchesWants(route(), ["long"])).toBe(false);
    expect(dedupe([{ route: route({ id: 1 }) }, { route: route({ id: 2, distance_km: 8.3 }) }, { route: route({ id: 3, distance_km: 14 }) }]).map((x) => x.route.id)).toEqual([1, 3]);
    expect(hasRealName("A-7 T2")).toBe(false);
    expect(displayTitle("RÍO DE LA MIEL")).toBe("Río de la Miel");
    expect(displayTitle("El Pinsapar (CA-9104)")).toBe("El Pinsapar (CA-9104)");
  });

  it("opens on the next weekend day", () => {
    expect(defaultDay(new Date(2026, 9, 7, 12))).toBe("2026-10-10");
    expect(defaultDay(new Date(2026, 9, 10, 8))).toBe("2026-10-10");
    expect(defaultDay(new Date(2026, 9, 10, 15))).toBe("2026-10-11");
    expect(nextDays(new Date(2026, 9, 24, 23), 3)).toEqual(["2026-10-24", "2026-10-25", "2026-10-26"]);
    expect(dayName("2026-10-10", new Date(2026, 9, 7))).toBe("Sábado");
    expect(dayName("2026-10-08", new Date(2026, 9, 7))).toBe("Mañana");
  });
});

describe("outings", () => {
  const today = new Date();
  const inDays = (n: number) => isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n));

  it("one per route: planning again moves it and keeps the backpack", () => {
    const o = planOuting(route(), inDays(2), "09:00", false);
    updateOuting(o.id, { packed: ["water"] });
    const again = planOuting(route(), inDays(5), "10:00", true);
    expect(getOutings()).toHaveLength(1);
    expect(again).toMatchObject({ id: o.id, date: inDays(5), packed: ["water"], outAndBack: true });
    planOuting(route({ id: 2 }), inDays(1), "09:00", false);
    expect(upcoming(getOutings(), today).map((x) => x.route.id)).toEqual([2, 1]);
    removeOuting(o.id);
    expect(getOutings()).toHaveLength(1);
    expect(JSON.parse(disk.get("outings.json")!)).toHaveLength(1);
  });

  it("counts days across the clock change and ignores a broken file", () => {
    expect(daysUntil("2026-10-26", new Date(2026, 9, 24, 22))).toBe(2);
    expect(parseOutings([{ id: "a" }, null, 3])).toEqual([]);
    expect(parseOutings("x")).toEqual([]);
  });
});

describe("backpack", () => {
  const keys = (o: Partial<Parameters<typeof packingList>[0]>) =>
    packingList({ walkMin: 180, people: 2, dogs: [], month: 10, ...o }).map((i) => i.key);

  it("adapts to the day and the dogs", () => {
    expect(keys({})).not.toContain("rain");
    expect(keys({ rainProb: 60, tMin: 3, lateLight: true, wet: true })).toEqual(expect.arrayContaining(["rain", "warm", "lamp", "socks"]));
    expect(keys({ tMax: 30 })).toContain("sun");
    expect(keys({})).not.toContain("leash");
    expect(keys({ dogs: [{ ...newDog(1), name: "Luna" }], wet: true })).toEqual(expect.arrayContaining(["dogwater", "leash", "towel", "treats"]));
  });

  it("water for everybody, more in the heat", () => {
    expect(peopleWater(180, 2)).toBe(3);
    expect(peopleWater(180, 2, 32)).toBe(5);
    expect(peopleWater(20, 1)).toBe(0.5);
  });
});
