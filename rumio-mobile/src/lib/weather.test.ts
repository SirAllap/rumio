import { describe, expect, it } from "vitest";

import { weatherDescription, weatherIcon } from "./weather";

describe("weatherDescription", () => {
  it("maps known Open-Meteo codes", () => {
    expect(weatherDescription(0)).toBe("Clear sky");
    expect(weatherDescription(65)).toBe("Heavy rain");
    expect(weatherDescription(95)).toBe("Thunderstorm");
  });
  it("falls back for unknown codes", () => {
    expect(weatherDescription(1234)).toBe("Unknown");
  });
});

describe("weatherIcon", () => {
  it("maps codes to an Ionicons glyph", () => {
    expect(weatherIcon(0)).toBe("sunny-outline");
    expect(weatherIcon(63)).toBe("rainy-outline");
    expect(weatherIcon(75)).toBe("snow-outline");
  });
  it("falls back to a cloud for unknown codes", () => {
    expect(weatherIcon(4242)).toBe("cloud-outline");
  });
});
