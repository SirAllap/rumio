import { describe, expect, it } from "vitest";

import { setLanguage } from "./i18n";
import { displayDescription } from "./routeText";

const OSM =
  "A hiking route — Ruta de la Minería de Bédar.\n\nImported from OpenStreetMap — © OpenStreetMap contributors (ODbL).";

describe("displayDescription", () => {
  it("drops the generated filler and translates the credit in Spanish", () => {
    setLanguage("es");
    expect(displayDescription(OSM)).toBe(
      "Importada de OpenStreetMap — © colaboradores de OpenStreetMap (ODbL)."
    );
  });

  it("keeps real descriptions", () => {
    setLanguage("en");
    expect(displayDescription("Sendero junto al río.\n\nImported from OpenStreetMap — © OpenStreetMap contributors (ODbL).")).toBe(
      "Sendero junto al río.\n\nImported from OpenStreetMap — © OpenStreetMap contributors (ODbL)."
    );
    expect(displayDescription(null)).toBe("");
  });
});
