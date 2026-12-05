import { describe, expect, it } from "vitest";

import { bestSteps, climbFromHeights, eleAt, estimateSteps, stepMilestone, walkClimb } from "./walkStats";

describe("walkStats", () => {
  it("estimates steps from distance", () => {
    expect(estimateSteps(7000)).toBe(10000);
    expect(estimateSteps(-5)).toBe(0);
  });

  it("uses the counter when it saw the whole walk", () => {
    expect(bestSteps(9500, 7000)).toEqual({ steps: 9500, approx: false });
  });

  it("falls back to the estimate when the counter missed most of it", () => {
    expect(bestSteps(1200, 7000)).toEqual({ steps: 10000, approx: true });
    expect(bestSteps(null, 7000)).toEqual({ steps: 10000, approx: true });
    expect(bestSteps(0, 7000).approx).toBe(true);
  });

  it("trusts the counter on very short walks", () => {
    expect(bestSteps(40, 150)).toEqual({ steps: 40, approx: false });
  });

  it("interpolates the height along the profile", () => {
    const prof: [number, number][] = [
      [0, 100],
      [2, 300],
    ];
    expect(eleAt(prof, 1)).toBe(200);
    expect(eleAt(prof, 5)).toBe(300);
    expect(eleAt([], 1)).toBeNull();
  });

  it("measures climb with hysteresis and altitude range", () => {
    expect(climbFromHeights([100, 101, 110, 108, 130, 120])).toEqual({ upM: 30, downM: 10, maxM: 130, minM: 100 });
    expect(climbFromHeights([5])).toBeNull();
  });

  it("ignores GPS height jitter", () => {
    const jitter = Array.from({ length: 40 }, (_, i) => 200 + (i % 2 ? 4 : -4));
    const c = walkClimb(jitter.map((ele) => ({ ele })), [], 3);
    expect(c?.upM).toBe(0);
  });

  it("uses the route profile up to where you walked when GPS heights are missing", () => {
    const prof: [number, number][] = [
      [0, 100],
      [1, 150],
      [2, 300],
    ];
    expect(walkClimb([], prof, 1)?.upM).toBe(50);
    expect(walkClimb([], prof, 2)?.maxM).toBe(300);
  });

  it("marks big step days", () => {
    expect(stepMilestone(9999)).toBeNull();
    expect(stepMilestone(12000)).toBe("10000");
    expect(stepMilestone(21000)).toBe("20000");
  });
});
