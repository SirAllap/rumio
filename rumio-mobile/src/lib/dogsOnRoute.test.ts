import { describe, expect, it } from "vitest";

import { dogSummary } from "./dogsOnRoute";
import type { TrailInfo } from "./trailPois";

const water = (km: number, offM = 10) => ({ kind: "water" as const, lat: 0, lng: 0, alongM: km * 1000, offM });

describe("dogSummary", () => {
  it("counts fountains and the river beside the path as water; finds the longest dry stretch", () => {
    const info: TrailInfo = {
      pois: [water(4.3), water(5.9), water(7.5), water(9, 500)],
      stretches: [
        { kind: "river", fromM: 0, toM: 3000 },
        { kind: "metal", fromM: 8000, toM: 8050, name: "Pasarela" },
        { kind: "dogLeashed", fromM: 0, toM: 12000 },
      ],
      area: { name: "Parque Natural de las Sierras de Cazorla, Segura y Las Villas", national: false },
      fetchedAt: 0,
    };
    const d = dogSummary(info, 14);
    expect(d.water.points).toEqual([4.3, 5.9, 7.5]); // the one 500 m off the path doesn't count
    expect(d.water.river).toEqual([[0, 3]]);
    expect(d.water.longestDry).toEqual([7.5, 14]);
    expect(d.watch[0]).toMatchObject({ kind: "metal", fromKm: 8, name: "Pasarela" });
    expect(d.rules[0]).toMatchObject({ kind: "dogLeashed" });
    expect(d.empty).toBe(false);
  });
  it("no data → empty; short gaps aren't worth a warning", () => {
    expect(dogSummary({ pois: [], stretches: [], fetchedAt: 0 }, 5).empty).toBe(true);
    expect(dogSummary({ pois: [water(1), water(3)], stretches: [], fetchedAt: 0 }, 4).water.longestDry).toBeNull();
  });
});
