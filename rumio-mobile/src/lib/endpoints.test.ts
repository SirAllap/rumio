import { describe, expect, it } from "vitest";

import { endpointName } from "./endpoints";

const wps = [
  { name: "Inicio · Panel del sendero (El Bosque)", point: { coordinates: [-5.50643, 36.76176] as [number, number] } },
  { name: "Final · Ecomuseo del Agua", point: { coordinates: [-5.46335, 36.76833] as [number, number] } },
  { name: "Fuente", point: { coordinates: [-5.46956, 36.76573] as [number, number] } },
];

describe("endpointName", () => {
  it("names each end after the nearest point of interest", () => {
    expect(endpointName(wps, { latitude: 36.7617, longitude: -5.5065 })).toBe("Panel del sendero (El Bosque)");
    expect(endpointName(wps, { latitude: 36.7685, longitude: -5.4629 })).toBe("Ecomuseo del Agua");
  });
  it("returns null when nothing is close", () => {
    expect(endpointName(wps, { latitude: 37, longitude: -4 })).toBeNull();
    expect(endpointName([], undefined)).toBeNull();
  });
});
