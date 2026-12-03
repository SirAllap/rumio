import { describe, expect, it } from "vitest";

import {
  buildSuggestions,
  kindsOf,
  openStateAt,
  score,
  slotAt,
  type Place,
} from "./afterRoute";

// Saturday 6 Dec 2025 in Spain (UTC+1). `at(h, m)` = that local time.
const OFF = 60;
const at = (h: number, m = 0) => new Date(Date.UTC(2025, 11, 6, h - 1, m));
const d = (day: number) => ({ year: 2025, month: 12, day });
const period = (day: number, oh: number, om: number, ch: number, cm: number) => ({
  open: { date: d(day), day: 6, hour: oh, minute: om },
  close: { date: d(day), day: 6, hour: ch, minute: cm },
});

const base = (over: Partial<Place>): Place => ({
  id: Math.random().toString(36),
  name: "X",
  types: [],
  lat: 37.9,
  lng: -2.9,
  operational: true,
  utcOffset: OFF,
  ...over,
});

describe("slotAt", () => {
  it("splits the day like Spain eats", () => {
    expect(slotAt(10 * 60)).toBe("breakfast");
    expect(slotAt(13 * 60)).toBe("lunch");
    expect(slotAt(16 * 60 + 20)).toBe("lunch");
    expect(slotAt(16 * 60 + 30)).toBe("afternoon");
    expect(slotAt(18 * 60)).toBe("afternoon");
    expect(slotAt(21 * 60)).toBe("dinner");
  });
});

describe("openStateAt", () => {
  const p = base({ periods: [period(6, 13, 0, 16, 30), period(6, 20, 30, 23, 30)] });
  it("open with minutes left", () => {
    const s = openStateAt(p, at(15, 50));
    expect(s).toMatchObject({ kind: "open", minsLeft: 40 });
  });
  it("opens later today for dinner", () => {
    expect(openStateAt(p, at(18, 0))).toMatchObject({ kind: "opensLater", inMins: 150 });
  });
  it("closed after the last period", () => {
    expect(openStateAt(p, at(23, 45))).toEqual({ kind: "closed" });
  });
  it("unknown without hours, closed with an empty list", () => {
    expect(openStateAt(base({}), at(12))).toEqual({ kind: "unknown" });
    expect(openStateAt(base({ periods: [] }), at(12))).toEqual({ kind: "closed" });
  });
  it("handles closing after midnight", () => {
    const bar = base({
      periods: [{ open: { date: d(6), hour: 19, minute: 0 }, close: { date: d(7), hour: 2, minute: 0 } }],
    });
    expect(openStateAt(bar, at(23, 30))).toMatchObject({ kind: "open", minsLeft: 150 });
  });
  it("always open (no close)", () => {
    const g = base({ periods: [{ open: { day: 0, hour: 0, minute: 0 } }] });
    expect(openStateAt(g, at(4))).toMatchObject({ kind: "open", closesAt: null });
  });
});

describe("score", () => {
  it("many good reviews beat a few perfect ones", () => {
    expect(score(base({ rating: 4.5, ratings: 900 }))).toBeGreaterThan(
      score(base({ rating: 4.9, ratings: 7 })),
    );
  });
});

describe("kindsOf", () => {
  it("bar_and_grill is both eating and tapas; bakery is coffee", () => {
    expect(kindsOf(base({ types: ["bar_and_grill"] }))).toEqual(["eat", "tapas"]);
    expect(kindsOf(base({ primaryType: "bakery", types: ["bakery", "store"] }))).toEqual(["coffee"]);
    expect(kindsOf(base({ types: ["mediterranean_restaurant"] }))).toEqual(["eat"]);
  });
  it("ignores supermarkets, petrol stations and hotels tagged as bakery/restaurant", () => {
    expect(kindsOf(base({ primaryType: "supermarket", types: ["supermarket", "bakery"] }))).toEqual([]);
    expect(kindsOf(base({ primaryType: "gas_station", types: ["gas_station", "cafe"] }))).toEqual([]);
    expect(kindsOf(base({ primaryType: "hotel", types: ["hotel", "restaurant"] }))).toEqual([]);
    expect(kindsOf(base({ primaryType: "hamburger_restaurant", types: ["hamburger_restaurant", "bar"] }))).toEqual(["eat", "tapas"]);
    expect(kindsOf(base({ primaryType: "cocktail_bar", types: ["cocktail_bar", "bar"] }))).toEqual(["tapas"]);
  });
});

describe("buildSuggestions", () => {
  const origin = { lat: 37.9, lng: -2.9 };
  const restaurant = base({
    id: "rest",
    name: "Venta",
    types: ["restaurant"],
    rating: 4.6,
    ratings: 500,
    terrace: true,
    lat: 37.95,
    periods: [period(6, 13, 0, 16, 30), period(6, 20, 30, 23, 30)],
  });
  const tavern = base({
    id: "bar",
    name: "Taberna",
    types: ["bar"],
    rating: 4.4,
    ratings: 300,
    dogs: true,
    lat: 37.9005,
    periods: [period(6, 12, 0, 23, 0)],
  });
  const cafe = base({
    id: "cafe",
    name: "Pastelería",
    types: ["bakery"],
    rating: 4.7,
    ratings: 200,
    outdoorSeating: undefined,
    terrace: false,
    lat: 37.9008,
    periods: [period(6, 9, 0, 20, 30)],
  } as Partial<Place>);
  const driveMin = { rest: { min: 12, m: 9000 } };

  it("at 13:00 suggests lunch, best rated first, nearby ones on foot", () => {
    const s = buildSuggestions([restaurant, tavern, cafe], {
      origin,
      readyAt: at(13),
      driveMin,
      maxDriveMin: 30,
      withDogs: false,
    });
    expect(s.map((x) => x.place.id)).toContain("rest");
    const bar = s.find((x) => x.place.id === "bar")!;
    expect(bar.walk).toBe(true);
    expect(s.find((x) => x.place.id === "rest")!.walk).toBe(false);
  });

  it("finishing at 16:10 with a 12-min drive: lunch is risky → call first", () => {
    const s = buildSuggestions([restaurant], {
      origin,
      readyAt: at(16, 0),
      driveMin,
      maxDriveMin: 30,
      withDogs: false,
    });
    expect(s[0]).toMatchObject({ callFirst: true, closingSoon: true });
  });

  it("finishing at 17:30: no restaurants open, taverns and cafés instead; dinner shown as later", () => {
    const s = buildSuggestions([restaurant, tavern, cafe], {
      origin,
      readyAt: at(17, 30),
      driveMin,
      maxDriveMin: 30,
      withDogs: false,
    });
    const ids = s.map((x) => x.place.id);
    expect(ids.slice(0, 2).sort()).toEqual(["bar", "cafe"]);
    expect(s.find((x) => x.place.id === "rest")?.open.kind).toBe("opensLater");
    expect(ids[ids.length - 1]).toBe("rest");
  });

  it("with dogs: drops places known to have no terrace and no dogs", () => {
    const s = buildSuggestions([restaurant, tavern, cafe], {
      origin,
      readyAt: at(17, 30),
      driveMin,
      maxDriveMin: 30,
      withDogs: true,
    });
    expect(s.map((x) => x.place.id)).not.toContain("cafe");
  });

  it("respects the driving limit and skips places closing within 15 min", () => {
    const far = { rest: { min: 45, m: 40000 } };
    expect(
      buildSuggestions([restaurant], { origin, readyAt: at(13), driveMin: far, maxDriveMin: 30, withDogs: false }),
    ).toHaveLength(0);
    expect(
      buildSuggestions([restaurant], { origin, readyAt: at(16, 8), driveMin, maxDriveMin: 30, withDogs: false }),
    ).toHaveLength(0);
  });
});

describe("partyAsk", () => {
  it("asks for a terrace table for the party with the dogs", async () => {
    const { partyAsk } = await import("./afterRoute");
    expect(partyAsk(2, 2)?.es).toBe("Pide mesa en terraza para 2 con 2 perros.");
    expect(partyAsk(1, 1)?.es).toBe("Pide mesa en terraza para 1 con 1 perro.");
    expect(partyAsk(1, 0)).toBeNull();
  });
});

describe("whereAt and anyKind", () => {
  it("takes the town of the nearest place", async () => {
    const { whereAt } = await import("./afterRoute");
    const near = base({ lat: 37.9001, town: "Cazorla", province: "Jaén" });
    const far = base({ lat: 37.92, town: "La Iruela", province: "Jaén" });
    expect(whereAt([far, near], { lat: 37.9, lng: -2.9 })?.town).toBe("Cazorla");
    const far2 = whereAt([base({ lat: 38.5, town: "Lejos", province: "Jaén" })], { lat: 37.9, lng: -2.9 });
    expect(far2?.province).toBe("Jaén");
    expect(far2?.town).toBeUndefined();
    expect(whereAt([], { lat: 37.9, lng: -2.9 })).toBeNull();
  });
  it("anyKind keeps shops (a cheese shop) and skips the slot/terrace filters", () => {
    const shop = base({ id: "q", primaryType: "food_store", types: ["food_store"], terrace: false, periods: [period(6, 10, 0, 19, 0)] });
    const o = { origin: { lat: 37.9, lng: -2.9 }, readyAt: at(17, 30), driveMin: {}, maxDriveMin: 30, withDogs: true };
    expect(buildSuggestions([shop], o)).toHaveLength(0);
    expect(buildSuggestions([shop], { ...o, anyKind: true })).toHaveLength(1);
  });
});
