import { describe, expect, it } from "vitest";

import { setLanguage } from "./i18n";
import { displayDescription, fromOsm } from "./routeText";

const OSM =
  "A hiking route — Ruta de la Minería de Bédar.\n\nImported from OpenStreetMap — © OpenStreetMap contributors (ODbL).";

describe("displayDescription", () => {
  it("drops the generated filler and the credit (fromOsm says it)", () => {
    setLanguage("es");
    expect(displayDescription(OSM)).toBe("");
    expect(fromOsm(OSM)).toBe(true);
  });

  it("keeps real descriptions", () => {
    setLanguage("en");
    expect(displayDescription("Sendero junto al río.\n\nImported from OpenStreetMap — © OpenStreetMap contributors (ODbL).")).toBe("Sendero junto al río.");
    expect(displayDescription(null)).toBe("");
  });
});
