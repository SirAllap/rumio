import { describe, expect, it, vi } from "vitest";

vi.mock("expo-file-system", () => ({ Paths: { document: { uri: "file:///doc" } }, File: class { exists = false; create() {} write() {} async text() { return ""; } delete() {} } }));
vi.mock("expo-notifications", () => ({}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("./prefs", () => ({ getPrefs: () => ({ dogs: 2, people: 2 }) }));

import { alertTimes, endText, eveText } from "./planAlerts";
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
