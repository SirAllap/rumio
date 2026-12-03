import { describe, expect, it } from "vitest";

import { setLanguage } from "./i18n";
import { breedHints, dogNames, newDog, parseDogs, type Dog } from "./dogs";
import {
  afterWalkChecks,
  areaRule,
  bestDogStart,
  carWarning,
  dogFeels,
  firstAid,
  groundTemps,
  groupSensitivity,
  heatLevel,
  heatSensitivity,
  hotGround,
  overComfort,
  restTomorrow,
  seasonRisks,
  waterFor,
  waterText,
} from "./petCare";
import type { HourlyPoint } from "./weather";

setLanguage("es");

const dog = (p: Partial<Dog>): Dog => ({ ...newDog(0), ...p });
const luna = dog({ name: "Luna", weightKg: 18 });
const toby = dog({ name: "Toby", weightKg: 30, coat: "double" });

const hour = (time: string, temperature: number, extra: Partial<HourlyPoint> = {}): HourlyPoint => ({
  time,
  temperature,
  apparentTemperature: temperature,
  precipitationProbability: 0,
  precipitation: 0,
  windspeed: 5,
  weathercode: 0,
  isDay: true,
  ...extra,
});

describe("dogs", () => {
  it("names them naturally, or falls back to 'tu perro'", () => {
    expect(dogNames([luna, toby])).toBe("Luna y Toby");
    expect(dogNames([luna, toby, dog({ name: "Kira" })])).toBe("Luna, Toby y Kira");
    expect(dogNames([luna])).toBe("Luna");
    expect(dogNames([dog({})])).toBe("tu perro");
    expect(dogNames([luna, dog({})])).toBe("tus perros");
    expect(dogNames([], 2)).toBe("tus perros");
  });
  it("parses saved dogs defensively", () => {
    const [d] = parseDogs([{ name: "  Luna ", weightKg: 999, age: "old", coat: "double", brachy: "yes" }]);
    expect(d).toMatchObject({ name: "Luna", weightKg: undefined, age: "adult", coat: "double", brachy: false });
    expect(parseDogs("nope")).toEqual([]);
  });
  it("hints short muzzle and double coat from the breed", () => {
    expect(breedHints("Bulldog francés").brachy).toBe(true);
    expect(breedHints("Husky siberiano").double).toBe(true);
    expect(breedHints("Podenco")).toEqual({ brachy: false, double: false });
  });
});

describe("heat", () => {
  it("a fit adult has no offset; short muzzle and age lower the thresholds", () => {
    expect(heatSensitivity(luna).deg).toBe(0);
    expect(heatSensitivity(dog({ brachy: true })).deg).toBe(4);
    const old = heatSensitivity(dog({ age: "senior", coat: "double" }));
    expect(old.deg).toBe(4); // 3 + 1 for two factors
    expect(old.why).toEqual(["es mayor", "pelo denso de doble capa"]);
    expect(groupSensitivity([luna, toby]).who?.name).toBe("Toby");
  });
  it("levels follow the thresholds; sensitive dogs get 'attention' from 20", () => {
    expect(heatLevel(19, true)).toBe("ok");
    expect(heatLevel(21, false)).toBe("ok");
    expect(heatLevel(21, true)).toBe("attention");
    expect(heatLevel(25, false)).toBe("caution");
    expect(heatLevel(29, false)).toBe("high");
    expect(heatLevel(32, false)).toBe("stop");
  });
  it("humidity over 70 % adds 2 °C, full sun on an open path 1 °C", () => {
    expect(dogFeels({ temperature: 24, humidity: 80, isDay: false }, 0)).toBe(26);
    expect(dogFeels({ temperature: 24, cloudCover: 10, isDay: true }, 0)).toBe(25);
    expect(dogFeels({ temperature: 24, cloudCover: 10, isDay: true }, 0, 0.6)).toBe(24); // shady route
    expect(dogFeels({ temperature: 24, cloudCover: 10, isDay: true }, 4)).toBe(29); // brachy
  });
  it("best start for the dogs is the coolest window", () => {
    const temps = [16, 17, 18, 20, 22, 25, 27, 29, 31, 32, 32, 31, 29, 27, 25, 23];
    const hours = temps.map((t, i) => hour(`2026-07-11T${String(i + 6).padStart(2, "0")}:00`, t, { cloudCover: 80 }));
    const b = bestDogStart(hours, [luna], "2026-07-11", 180);
    expect(b?.time).toBe("2026-07-11T06:00");
    expect(b?.level).toBe("attention" === b?.level ? "attention" : "ok");
  });
});

describe("ground", () => {
  it("25 °C in full sun ≈ 52 °C tarmac", () => {
    expect(groundTemps(hour("2026-07-11T14:00", 25, { radiation: 950 })).tarmac).toBe(53);
    expect(groundTemps(hour("2026-07-11T14:00", 25, { radiation: 950 })).rock).toBeLessThan(50);
  });
  it("finds the burning window", () => {
    const hours = [8, 10, 12, 14, 16, 18, 20].map((h, i) =>
      hour(`2026-07-11T${String(h).padStart(2, "0")}:00`, [20, 24, 28, 30, 29, 26, 22][i], { radiation: [150, 500, 850, 900, 650, 300, 0][i] }),
    );
    expect(hotGround(hours, "2026-07-11")).toEqual({ from: "12:00", to: "17:00", max: 56 });
    expect(hotGround(hours.map((h) => ({ ...h, radiation: 100 })), "2026-07-11")).toBeNull();
  });
});

describe("water", () => {
  it("scales with weight, hours and heat, with margin", () => {
    const w = waterFor([luna, toby], 4, 30);
    // Luna 18 kg × 25 ml × 4 h × 1.25 = 2.25 → 2.5; Toby 30 × 25 = 750/h → 3.75 → 4
    expect(w.perDog.map((d) => d.litres)).toEqual([2.5, 4]);
    expect(w.total).toBe(6.5);
    expect(waterFor([luna], 3, 12).perDog[0].litres).toBe(1);
  });
  it("caps at about a litre an hour for big dogs and says when weight was assumed", () => {
    expect(waterFor([dog({ weightKg: 60 })], 2, 32).perDog[0].litres).toBe(2.5);
    const w = waterFor([dog({ name: "Kira" })], 2, 20);
    expect(w.assumed).toBe(true);
    expect(waterText(w, [dog({ name: "Kira" })])).toMatch(/Unos 1 L de agua para Kira.*20 kg/);
    expect(waterText(waterFor([luna, toby], 4, 30), [luna, toby])).toContain("para Luna y Toby (Luna 2,5 L, Toby 4 L)");
  });
});

describe("season", () => {
  const ids = (d: Date, t = {}) => seasonRisks(d, t).map((r) => r.id);
  it("processionary in pine woods Dec–May, worst Feb–May", () => {
    expect(ids(new Date(2027, 2, 10), { pine: true })).toContain("processionary");
    expect(seasonRisks(new Date(2027, 2, 10), { pine: true })[0].level).toBe("warn");
    expect(seasonRisks(new Date(2026, 11, 10), { pine: true })[0].level).toBe("info");
    expect(ids(new Date(2027, 2, 10), { wood: true })).not.toContain("processionary"); // known, not pine
    expect(ids(new Date(2027, 7, 10), { pine: true })).not.toContain("processionary");
  });
  it("hunting Oct–Feb, warn on weekends", () => {
    const sat = new Date(2026, 11, 5);
    const r = seasonRisks(sat, { wood: true }).find((x) => x.id === "hunting");
    expect(r?.level).toBe("warn");
    expect(seasonRisks(new Date(2026, 11, 2), { wood: true }).find((x) => x.id === "hunting")?.level).toBe("info");
    expect(ids(new Date(2027, 5, 5))).not.toContain("hunting");
  });
  it("summer: foxtails with grass, algae with still water, sandflies warn at dusk", () => {
    const jul = new Date(2027, 6, 10);
    expect(ids(jul, { grass: true, stillWater: true })).toEqual(expect.arrayContaining(["foxtails", "ticks", "sandflies", "algae"]));
    expect(ids(jul, { wood: true })).not.toContain("algae");
    expect(seasonRisks(jul, { wood: true }, { endHour: 21 }).find((x) => x.id === "sandflies")?.level).toBe("warn");
  });
  it("snow only up high in the cold months; texts say 'season', never 'it's here'", () => {
    expect(ids(new Date(2027, 0, 10), { maxEleM: 1800 })).toContain("snow");
    expect(ids(new Date(2027, 0, 10), { maxEleM: 900 })).not.toContain("snow");
    for (const r of seasonRisks(new Date(2027, 3, 10))) expect(r.why).toMatch(/temporada|meses/i);
  });
});

describe("rules", () => {
  it("Doñana banned since 6 Nov 2026, Sierra Nevada on a leash, national parks to check", () => {
    const donana = { name: "Espacio Natural de Doñana", national: true };
    expect(areaRule(donana, new Date(2026, 11, 3))?.level).toBe("no");
    expect(areaRule(donana, new Date(2026, 9, 3))?.level).toBe("check");
    expect(areaRule({ name: "Parque Nacional de Sierra Nevada", national: true }, new Date())?.level).toBe("leash");
    expect(areaRule({ name: "Ordesa", national: true }, new Date())?.level).toBe("check");
    expect(areaRule({ name: "Sierras de Cazorla", national: false }, new Date())?.level).toBe("leash");
    expect(areaRule({ name: "X", national: false, dog: "no" }, new Date())?.level).toBe("no");
    expect(areaRule(undefined, new Date())).toBeNull();
  });
});

describe("after and extras", () => {
  it("checklist by season", () => {
    expect(afterWalkChecks(new Date(2027, 5, 1)).join()).toMatch(/Espigas.*Garrapatas/);
    expect(afterWalkChecks(new Date(2027, 0, 1)).join()).not.toMatch(/Espigas|Garrapatas/);
  });
  it("car, rest and comfort warnings", () => {
    expect(carWarning(15, [luna])).toBeNull();
    expect(carWarning(24, [luna, toby])).toContain("No dejes a Luna y Toby en el coche");
    expect(restTomorrow({ tempMax: 20, km: 8, climbM: 300, dogs: [luna] })).toBeNull();
    expect(restTomorrow({ tempMax: 29, km: 8, climbM: 300, dogs: [luna] })).toContain("Luna");
    expect(overComfort([dog({ name: "Kira", comfortKm: 8 }), luna], 12, 400)).toContain("Kira suele");
    expect(overComfort([luna], 30, 2000)).toBeNull();
  });
  it("first-aid cards are complete", () => {
    const cards = firstAid();
    expect(cards.map((c) => c.id)).toEqual(["heat", "processionary", "viper", "pad", "foxtail", "exhausted"]);
    for (const c of cards) expect(c.steps.length).toBeGreaterThan(1);
  });
});

describe("dog check reminder", () => {
  it("names them and lists the season's checks", async () => {
    const { dogCheckText } = await import("./petCare");
    const r = dogCheckText(new Date(2027, 5, 1), [luna, toby]);
    expect(r.title).toBe("🐾 Repaso a Luna y Toby");
    expect(r.body).toMatch(/^Espigas.*Garrapatas.*Almohadillas.*Cojera.*Agua fresca/);
  });
});
