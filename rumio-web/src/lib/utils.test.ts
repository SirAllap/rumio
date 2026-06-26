import { describe, expect, it } from "vitest";

import {
  ACTIVITY_LABELS,
  DIFFICULTY_LABELS,
  cn,
  formatDuration,
} from "./utils";

describe("formatDuration", () => {
  it("formats minutes under an hour", () => {
    expect(formatDuration(45)).toBe("45min");
  });
  it("formats hours and minutes", () => {
    expect(formatDuration(135)).toBe("2h 15min");
  });
  it("rounds fractional minutes", () => {
    expect(formatDuration(59.6)).toBe("1h 0min");
  });
});

describe("label maps", () => {
  it("covers the backend difficulty values", () => {
    expect(Object.keys(DIFFICULTY_LABELS)).toEqual([
      "easy",
      "moderate",
      "hard",
      "very_hard",
    ]);
  });
  it("labels each activity type", () => {
    expect(ACTIVITY_LABELS.hiking).toBe("Hiking");
    expect(ACTIVITY_LABELS.trail_running).toBe("Trail running");
  });
});

describe("cn", () => {
  it("merges and dedupes tailwind classes", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
    expect(cn("text-sm", false && "hidden", "font-bold")).toBe(
      "text-sm font-bold"
    );
  });
});
