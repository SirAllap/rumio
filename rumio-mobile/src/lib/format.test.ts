import { describe, expect, it } from "vitest";

import { formatDistance, formatDuration, formatElevation } from "./format";

describe("formatDuration", () => {
  it("formats minutes under an hour", () => {
    expect(formatDuration(45)).toBe("45min");
  });
  it("formats hours and minutes", () => {
    expect(formatDuration(135)).toBe("2h 15min");
  });
  it("rounds the total first (no '1h 60min')", () => {
    expect(formatDuration(119.6)).toBe("2h 0min");
    expect(formatDuration(59.6)).toBe("1h 0min");
  });
});

describe("formatDistance", () => {
  it("uses metres under 1 km", () => {
    expect(formatDistance(0.4)).toBe("400 m");
  });
  it("uses km at or above 1 km", () => {
    expect(formatDistance(5.689)).toBe("5.69 km");
  });
});

describe("formatElevation", () => {
  it("rounds to whole metres", () => {
    expect(formatElevation(123.5)).toBe("124 m");
    expect(formatElevation(0)).toBe("0 m");
  });
});
