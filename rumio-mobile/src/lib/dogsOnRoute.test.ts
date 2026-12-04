import { describe, expect, it, vi } from "vitest";

vi.mock("expo-file-system", () => ({ Paths: { document: { uri: "file:///doc" }, cache: { uri: "file:///c" } }, File: class { exists = false; create() {} write() {} textSync() { return ""; } async text() { return ""; } delete() {} }, Directory: class { exists = false; create() {} } }));

import { newDog, type Dog } from "./dogs";
import { dogNote, dogSpots, dogSummary, livestockAdvice, nextDogAlert, spotAdvice } from "./dogsOnRoute";
import { setLanguage } from "./i18n";
import { INSIDE_SAMPLES, overpassQuery, parseOverpass, type TrailInfo } from "./trailPois";

setLanguage("es");

const water = (km: number, offM = 10) => ({ kind: "water" as const, lat: 0, lng: 0, alongM: km * 1000, offM });
const base = { hazards: [], terrain: {}, fetchedAt: 0 };
const dog = (p: Partial<Dog>): Dog => ({ ...newDog(0), ...p });
const luna = dog({ name: "Luna" });
const toby = dog({ name: "Toby", reactive: true });

describe("dogSummary", () => {
  it("counts fountains and the river beside the path as water; finds the longest dry stretch", () => {
    const info: TrailInfo = {
      ...base,
      pois: [water(4.3), water(5.9), water(7.5), water(9, 500)],
      stretches: [
        { kind: "river", fromM: 0, toM: 3000 },
        { kind: "metal", fromM: 8000, toM: 8050, name: "Pasarela" },
        { kind: "dogLeashed", fromM: 0, toM: 12000 },
      ],
      area: { name: "Parque Natural de las Sierras de Cazorla, Segura y Las Villas", national: false },
    };
    const d = dogSummary(info, 14);
    expect(d.water.points).toEqual([4.3, 5.9, 7.5]); // the one 500 m off the path doesn't count
    expect(d.water.river).toEqual([[0, 3]]);
    expect(d.water.longestDry).toEqual([7.5, 14]);
    expect(d.watch[0]).toMatchObject({ kind: "metal", fromKm: 8, name: "Pasarela" });
    expect(d.rules[0]).toMatchObject({ kind: "dogLeashed" });
    expect(d.empty).toBe(false);
  });
  it("no data → empty; short gaps aren't worth a warning; old cache without hazards works", () => {
    expect(dogSummary({ ...base, pois: [], stretches: [] }, 5).empty).toBe(true);
    expect(dogSummary({ ...base, pois: [water(1), water(3)], stretches: [] }, 4).water.longestDry).toBeNull();
    const old = { pois: [], stretches: [], fetchedAt: 0 } as unknown as TrailInfo;
    expect(dogSummary(old, 3).spots).toEqual([]);
  });
});

describe("spots", () => {
  const info: TrailInfo = {
    ...base,
    pois: [],
    hazards: [
      { kind: "cattleGrid", lat: 0, lng: 0, alongM: 1200, offM: 5 },
      { kind: "ford", lat: 0, lng: 0, alongM: 3000, offM: 5 },
      { kind: "stile", lat: 0, lng: 0, alongM: 5000, offM: 300 }, // off the path
    ],
    stretches: [
      { kind: "ford", fromM: 3010, toM: 3030 },
      { kind: "road", fromM: 2000, toM: 2030 },
      { kind: "road", fromM: 6000, toM: 6500 },
      { kind: "cliff", fromM: 4000, toM: 4300 },
      { kind: "paved", fromM: 0, toM: 400 },
    ],
  };
  it("merges point and way fords, drops far spots, sorts", () => {
    expect(dogSpots(info).map((s) => s.kind)).toEqual(["paved", "cattleGrid", "road", "ford", "cliff", "road"]);
  });
  it("advice names the dogs and says what to do", () => {
    const two = [luna, toby];
    expect(spotAdvice({ kind: "cattleGrid", fromM: 0, toM: 0 }, two).todo).toContain("Coge a Luna y Toby en brazos o busca la puerta lateral");
    expect(spotAdvice({ kind: "cliff", fromM: 0, toM: 200 }, two).todo).toMatch(/^Átalos aquí/);
    expect(spotAdvice({ kind: "cliff", fromM: 0, toM: 200 }, [luna]).todo).toMatch(/^Átalo aquí/);
    expect(spotAdvice({ kind: "road", fromM: 0, toM: 30 }, two).title).toBe("Cruce de carretera");
    expect(spotAdvice({ kind: "road", fromM: 0, toM: 500 }, two).title).toBe("Tramo junto a carretera");
    expect(livestockAdvice(two)).toMatch(/Luna y Toby atados.*Toby reacciona/);
  });
  it("navigation announces each spot once, 200 m ahead; paved only when hot", () => {
    const spots = dogSpots(info);
    const said = new Set<string>();
    expect(nextDogAlert(spots, 900, said)).toBeNull(); // 300 m away
    expect(nextDogAlert(spots, 1000, said)?.spot.kind).toBe("cattleGrid");
    expect(nextDogAlert(spots, 100, said, { hot: true })?.spot.kind).toBe("paved");
    expect(nextDogAlert(spots, 100, said)).toBeNull();
    said.add("cattleGrid@1200");
    expect(nextDogAlert(spots, 1100, said)).toBeNull();
    expect(nextDogAlert(spots, 1850, said)?.spot.kind).toBe("road");
    // Already past it (and not inside it): not announced late.
    expect(nextDogAlert(spots, 2300, new Set(["cattleGrid@1200"]))?.spot.kind).toBeUndefined();
  });
  it("route note and 🐾", () => {
    const good = dogSummary({ ...base, pois: [water(2), water(4), water(6)], stretches: [], terrain: { wood: true } }, 7);
    expect(dogNote(good, false)).toEqual({ good: true, text: "Buena para perros: agua y sombra" });
    expect(dogNote(dogSummary(info, 7), false).good).toBe(false);
    expect(dogNote(good, true).text).toBe("Prohibido llevar perros");
  });
});

describe("parseOverpass for the dogs", () => {
  // A straight 2 km track going north.
  const track = Array.from({ length: 21 }, (_, i) => ({ latitude: 37.9 + i * 0.0009, longitude: -2.9 }));
  it("reads cattle grids, cliffs, roads, terrain and the area", () => {
    const json: Parameters<typeof parseOverpass>[0] = {
      elements: [
        { type: "node" as const, id: 1, lat: 37.9045, lon: -2.9, tags: { barrier: "cattle_grid" } },
        { type: "node" as const, id: 2, lat: 37.909, lon: -2.9001, tags: { amenity: "drinking_water" } },
        {
          type: "way" as const,
          id: 3,
          tags: { natural: "cliff" },
          geometry: [
            { lat: 37.91, lon: -2.9002 },
            { lat: 37.913, lon: -2.9002 },
          ],
        },
        {
          type: "way" as const,
          id: 4,
          tags: { highway: "secondary", name: "A-319" },
          geometry: [
            { lat: 37.915, lon: -2.905 },
            { lat: 37.915, lon: -2.895 },
          ],
        },
        { type: "way" as const, id: 5, tags: { natural: "wood", leaf_type: "needleleaved" } },
        { type: "relation" as const, id: 6, tags: { landuse: "meadow", meadow: "pasture" } },
        { type: "area" as const, id: 7, tags: { boundary: "protected_area", name: "Sierras de Cazorla" } },
      ],
    };
    const r = parseOverpass(json, track);
    expect(r.hazards).toEqual([expect.objectContaining({ kind: "cattleGrid" })]);
    expect(r.hazards[0].alongM).toBeGreaterThan(480);
    expect(r.hazards[0].alongM).toBeLessThan(520);
    expect(r.pois).toHaveLength(1);
    expect(r.stretches.map((s) => s.kind)).toEqual(["cliff", "road"]);
    expect(r.terrain).toEqual({ wood: true, pine: true, grass: true, pasture: true });
    expect(r.area?.name).toBe("Sierras de Cazorla");
  });
  it("the query asks for the new things", () => {
    const q = overpassQuery(track);
    for (const k of ["cattle_grid", "natural=cliff", "ford=yes", "bridge:structure", "wood|grassland", "reservoir"]) expect(q).toContain(k);
    expect(q.match(/around:/g)).toHaveLength(3); // one area search per element type
  });
  it("asks what the path is inside of at points along it (big woods)", () => {
    const long = Array.from({ length: 80 }, (_, i) => ({ latitude: 37, longitude: -5.4 + i * 0.002 }));
    const q = overpassQuery(long);
    expect(q.match(/is_in\(/g)).toHaveLength(1 + INSIDE_SAMPLES);
    expect(q).toContain("area.f[");
    // A wood found only that way (its outline far from the path) still counts.
    const r = parseOverpass({ elements: [{ type: "area", id: 1, tags: { landuse: "forest", name: "Pinsapar" } }] }, track);
    expect(r.terrain.wood).toBe(true);
    expect(r.terrain.pine).toBe(true);
    expect(r.area).toBeFalsy();
  });
});
