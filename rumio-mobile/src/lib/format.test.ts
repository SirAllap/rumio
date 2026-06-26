import { describe, expect, it } from "vitest";

import { formatDistance, formatDuration } from "./format";

describe("formatDuration", () => {
  it("formats minutes under an hour", () => {
    expect(formatDuration(45)).toBe("45min");
  });
  it("formats hours and minutes", () => {
    expect(formatDuration(135)).toBe("2h 15min");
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
