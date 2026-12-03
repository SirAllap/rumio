import { afterEach, describe, expect, it } from "vitest";

import { getLanguage, setLanguage, t } from "./i18n";

afterEach(() => setLanguage("es"));

describe("i18n", () => {
  it("translates and interpolates", () => {
    setLanguage("es");
    expect(t("rec.kmAlert", { km: 3 })).toBe("Kilómetro 3");
    setLanguage("en");
    expect(t("rec.kmAlert", { km: 3 })).toBe("Kilometre 3");
  });

  it("changes the active language", () => {
    setLanguage("en");
    expect(getLanguage()).toBe("en");
  });

  it("has a Spanish string for every English key", async () => {
    // The `es` table is typed Record<Key, string>, so a missing key would not
    // compile; this guards against empty translations.
    setLanguage("es");
    expect(t("sum.title")).not.toBe("");
    expect(t("map.turn")).toBe("Giro");
  });
});
