import { describe, expect, it } from "vitest";

import { ApiError } from "./api";
import {
  ACTIVITY_LABELS,
  DIFFICULTY_LABELS,
  cn,
  formatApiError,
  formatDistance,
  formatDuration,
  formatElevation,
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

describe("formatDistance", () => {
  it("uses metres under 1 km", () => {
    expect(formatDistance(0.479)).toBe("479 m");
  });
  it("uses km with two decimals at or above 1 km", () => {
    expect(formatDistance(2.84)).toBe("2.84 km");
  });
});

describe("formatElevation", () => {
  it("rounds to whole metres", () => {
    expect(formatElevation(123.5)).toBe("124 m");
    expect(formatElevation(30)).toBe("30 m");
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

describe("formatApiError", () => {
  it("flattens DRF field errors into a sentence", () => {
    const err = new ApiError(400, {
      username: ["This field is required."],
      password: ["Too short.", "Too common."],
    });
    expect(formatApiError(err)).toBe(
      "This field is required. Too short. Too common."
    );
  });
  it("falls back for non-ApiError values", () => {
    expect(formatApiError(new Error("boom"), "Fallback.")).toBe("Fallback.");
    expect(formatApiError(null)).toBe(
      "Something went wrong. Please try again."
    );
  });
  it("uses the fallback when the error data is empty", () => {
    expect(formatApiError(new ApiError(500, {}), "Server error.")).toBe(
      "Server error."
    );
  });
});
