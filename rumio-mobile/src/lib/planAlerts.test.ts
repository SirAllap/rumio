import { describe, expect, it, vi } from "vitest";

vi.mock("expo-file-system", () => ({ Paths: { document: { uri: "file:///doc" } }, File: class { exists = false; create() {} write() {} async text() { return ""; } delete() {} } }));
const phone = vi.hoisted(() => ({ live: new Map<string, { title: string; body: string; data?: unknown }>(), n: 0 }));
vi.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
  setNotificationChannelAsync: async () => undefined,
  getPermissionsAsync: async () => ({ status: "granted" }),
  scheduleNotificationAsync: async (r: { content: { title: string; body: string } }) => {
    await new Promise((done) => setTimeout(done, 2));
    const id = `n${++phone.n}`;
    phone.live.set(id, r.content);
    return id;
  },
  cancelScheduledNotificationAsync: async (id: string) => void phone.live.delete(id),
}));
vi.mock("./places", () => ({ PLACES_ENABLED: false }));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("./prefs", () => ({ getPrefs: () => ({ dogs: 2, people: 2, dogsInfo: [] }) }));

import { alertTimes, cancelAllPlanAlerts, cancelPlanAlerts, endText, eveText, hasPlanAlerts, schedulePlanAlerts } from "./planAlerts";
import { buildDayPlan } from "./dayPlan";

const flat: [number, number][] = [[0, 800], [10, 800]];
const plan = (h: number, walk: number) =>
  buildDayPlan({ start: new Date(2030, 5, 8, h), profile: flat, oneWayWalkMin: walk, outAndBack: false, pois: [], lat: 37.95, lng: -2.85 });

describe("plan reminders", () => {
  it("evening before at 20:00 and at the finish", () => {
    const p = plan(10, 90);
    const t = alertTimes(p, new Date(2030, 5, 1));
    expect(t.eve?.getDate()).toBe(7);
    expect(t.eve?.getHours()).toBe(20);
    expect(t.end?.getTime()).toBe(p.end.getTime());
    expect(alertTimes(p, new Date(2030, 5, 8, 9)).eve).toBeUndefined();
  });
  it("evening text: when to leave, finish and lunch", () => {
    const p = plan(13, 180);
    const { title, body } = eveText(p, "Río Borosa", new Date(2030, 5, 8, 10, 40));
    expect(title).toBe("Mañana: Río Borosa");
    expect(body).toMatch(/^Sal a las 10:40; empiezas a las 13:00 y terminas hacia las 16:/);
    expect(body).toMatch(/llevad comida/);
  });
  it("finish text names the best open place", () => {
    const best = { place: { name: "Taberna", rating: 4.6 }, walk: true, travelMin: 4 } as never;
    expect(endText(best, 5).body).toBe("Taberna (★ 4,6), a 4 min andando, abierto y 4 sitios más. Toca para verlos.");
    expect(endText(undefined, 0).body).toMatch(/no hay nada abierto/);
  });
});

describe("scheduling", () => {
  const ask = (h: number, routeId = 7) =>
    schedulePlanAlerts({ routeId, routeName: "Río", plan: plan(h, 90), end: { lat: 37, lng: -5 }, outingId: "o1", weather: "Lluvia 85 %, 10°" });

  it("says what the weather will be and opens the outing", async () => {
    expect(await ask(10)).toBeTruthy();
    const eve = [...phone.live.values()].find((n) => n.title === "Mañana: Río")!;
    expect(eve.body).toContain("Previsión: lluvia 85 %, 10°.");
    expect(eve.data).toEqual({ type: "outing", outing_id: "o1" });
    await cancelPlanAlerts(7);
    expect(phone.live.size).toBe(0);
    expect(hasPlanAlerts(7)).toBe(false);
  });

  it("the last change wins, and a cancel leaves nothing behind", async () => {
    const [a, b] = await Promise.all([ask(9), ask(11)]);
    expect(a).toBeUndefined();
    expect(b).toBeTruthy();
    expect(phone.live.size).toBe(3);
    expect([...phone.live.values()].some((n) => n.body.includes("9:00"))).toBe(false);
    const under = ask(12);
    await new Promise((done) => setTimeout(done, 1));
    await cancelPlanAlerts(7);
    await under;
    await new Promise((done) => setTimeout(done, 5));
    expect(phone.live.size).toBe(0);
    await Promise.all([ask(10, 1), ask(10, 2)]);
    await cancelAllPlanAlerts();
    expect(phone.live.size).toBe(0);
  });
});
