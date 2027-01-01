import { beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, string>());
const phone = vi.hoisted(() => ({ n: 0, live: new Map<string, { content: { title: string; body: string }; trigger: unknown }>() }));
const wx = vi.hoisted(() => ({ days: [] as unknown[] }));

vi.mock("expo-file-system", () => ({
  Paths: { document: "doc" },
  File: class {
    uri: string;
    constructor(...p: string[]) {
      this.uri = p.join("/");
    }
    get exists() {
      return disk.has(this.uri);
    }
    create() {}
    write(s: string) {
      disk.set(this.uri, s);
    }
    textSync() {
      return disk.get(this.uri) ?? "";
    }
    async text() {
      return this.textSync();
    }
    delete() {
      disk.delete(this.uri);
    }
  },
}));
vi.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
  setNotificationChannelAsync: async () => undefined,
  getPermissionsAsync: async () => ({ status: "granted" }),
  scheduleNotificationAsync: async (r: { content: { title: string; body: string }; trigger: unknown }) => {
    const id = `n${++phone.n}`;
    phone.live.set(id, r);
    return id;
  },
  cancelScheduledNotificationAsync: async (id: string) => void phone.live.delete(id),
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" }, AppState: {} }));
vi.mock("./places", () => ({ PLACES_ENABLED: false }));
vi.mock("./prefs", () => ({ loadPrefs: async () => undefined, getPrefs: () => ({ dogs: 0, people: 2, dogsInfo: [] }) }));
vi.mock("./dayForecasts", () => ({ daysFor: async (p: unknown[]) => p.map(() => wx.days) }));

import { updateFor } from "./appUpdate";
import { buildDayPlan } from "./dayPlan";
import { checkOutings, quietHours, worsened } from "./outingWatch";
import { clearOutings, getOutings, planOuting } from "./outings";
import { setLanguage } from "./i18n";
import { isoDay } from "./pickForDay";
import { cancelPlanAlerts, schedulePlanAlerts, withWeather } from "./planAlerts";
import type { RouteListItem } from "./types";
import type { DayForecast } from "./weekend";

const at = (n: number, h = 12) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(h, 0, 0, 0);
  return d;
};
const sun = (date: string): DayForecast => ({ date, code: 1, tMax: 19, tMin: 9, rainProb: 5, windMax: 12 });
const rain = (date: string): DayForecast => ({ date, code: 63, tMax: 13, tMin: 8, rainProb: 85, windMax: 30 });
const route = { id: 7, title: "Río", distance_km: 5, elevation_gain_m: 100, start_point: { type: "Point", coordinates: [-5.4, 36.7] } } as unknown as RouteListItem;
const day = isoDay(at(3));
const later = isoDay(at(4));
const notices = () => [...phone.live.values()].filter((r) => r.trigger === null).map((r) => r.content);

describe("watching the forecast of what's planned", () => {
  beforeEach(() => {
    setLanguage("es");
    clearOutings();
    phone.live.clear();
  });

  it("worse means bad now and not before, or a clear drop", () => {
    expect(worsened(sun(day), rain(day))).toBe(true);
    expect(worsened(rain(day), rain(day))).toBe(false);
    expect(worsened(rain(day), sun(day))).toBe(false);
    expect(worsened(sun(day), { ...sun(day), rainProb: 15 })).toBe(false);
  });

  it("says it once, with a better day", async () => {
    planOuting(route, day, "10:00", false);
    wx.days = [sun(day), sun(later)];
    await checkOutings(at(0));
    expect(notices()).toHaveLength(0);
    wx.days = [rain(day), sun(later)];
    await checkOutings(at(0));
    await checkOutings(at(0));
    expect(notices()).toHaveLength(1);
    expect(notices()[0].body).toMatch(/85 %.*(Mejor)/);
  });

  it("planned knowing it rains: no news", async () => {
    planOuting(route, day, "10:00", false);
    wx.days = [rain(day)];
    await checkOutings(at(0));
    await checkOutings(at(0));
    expect(notices()).toHaveLength(0);
  });

  it("waits for the morning at night", async () => {
    expect([quietHours(at(0, 3)), quietHours(at(0, 23)), quietHours(at(0, 9))]).toEqual([true, true, false]);
    planOuting(route, day, "10:00", false);
    wx.days = [sun(day)];
    await checkOutings(at(0));
    wx.days = [rain(day)];
    await checkOutings(at(0, 23));
    expect(notices()).toHaveLength(0);
    await checkOutings(at(1, 9));
    expect(notices()).toHaveLength(1);
  });

  it("moved to another day: what you knew of the old one doesn't count", async () => {
    planOuting(route, day, "10:00", false);
    wx.days = [sun(day), rain(later)];
    await checkOutings(at(0));
    planOuting(route, later, "10:00", false);
    await checkOutings(at(0));
    expect(notices()).toHaveLength(0);
    expect(getOutings()[0].forecast?.date).toBe(later);
  });

  it("the evening reminder carries the latest forecast, and is still cancellable", async () => {
    const o = planOuting(route, day, "10:00", false);
    const plan = buildDayPlan({ start: at(3, 10), profile: [[0, 800], [5, 800]], oneWayWalkMin: 90, outAndBack: false, pois: [], lat: 36.7, lng: -5.4 });
    await schedulePlanAlerts({ routeId: 7, routeName: "Río", plan, end: { lat: 36.7, lng: -5.4 }, outingId: o.id, weather: "Sol, 19°" });
    const eve = () => [...phone.live.values()].filter((r) => r.trigger && r.content.title.startsWith("Mañana"));
    expect(eve()[0].content.body).toContain("Previsión: sol, 19°.");
    wx.days = [rain(day)];
    await checkOutings(at(0));
    expect(eve()).toHaveLength(1);
    expect(eve()[0].content.body).toContain("lluvia 85 %, 13°.");
    await cancelPlanAlerts(7);
    expect(phone.live.size).toBe(0);
  });

  it("no forecast, no gap in the text", () => {
    expect(withWeather("Sal a las 9. Previsión: {weather}. ¡Ojo!", undefined)).toBe("Sal a las 9. ¡Ojo!");
  });
});

describe("new version notice", () => {
  it("only for a higher build than mine that I haven't put off", () => {
    expect(updateFor(40, { latest: 41, dismissed: 0 })).toBe(41);
    expect(updateFor(41, { latest: 41, dismissed: 0 })).toBe(0);
    expect(updateFor(40, { latest: 41, dismissed: 41 })).toBe(0);
    expect(updateFor(40, { latest: 42, dismissed: 41 })).toBe(42);
    expect(updateFor(0, { latest: 42, dismissed: 0 })).toBe(0);
  });
});
