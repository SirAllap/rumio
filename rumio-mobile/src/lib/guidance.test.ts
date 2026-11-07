import { describe, expect, it } from "vitest";

import { crossedRemainingKm, guidanceTarget, hintFor, relativeBearing } from "./guidance";
import { haversine } from "./gpx";

const path = Array.from({ length: 11 }, (_, i) => ({ latitude: 37 + i * 0.0005, longitude: -5 }));

describe("relativeBearing", () => {
  it("is zero when facing the target", () => {
    expect(relativeBearing(90, 90)).toBe(0);
  });
  it("is positive when the target is to the right", () => {
    expect(relativeBearing(100, 90)).toBe(10);
    expect(relativeBearing(10, 350)).toBe(20);
  });
  it("is negative when the target is to the left", () => {
    expect(relativeBearing(350, 10)).toBe(-20);
  });
  it("is 180 when it is straight behind", () => {
    expect(relativeBearing(270, 90)).toBe(180);
  });
});

describe("hintFor", () => {
  it("maps angles to plain hints", () => {
    expect(hintFor(0)).toBe("straight");
    expect(hintFor(24)).toBe("straight");
    expect(hintFor(60)).toBe("right");
    expect(hintFor(-60)).toBe("left");
    expect(hintFor(170)).toBe("back");
    expect(hintFor(-170)).toBe("back");
  });
});

describe("guidanceTarget", () => {
  const near = { index: 2, point: path[2], distanceM: 5, segmentT: 0 };
  it("points back at the track when off route", () => {
    expect(guidanceTarget(path, near, true)).toEqual(path[2]);
  });
  it("looks about aheadM down the track when on route", () => {
    const t = guidanceTarget(path, near, false, 30);
    expect(Math.abs(haversine(path[2], t) - 30)).toBeLessThan(2);
    expect(t.latitude).toBeGreaterThan(path[2].latitude);
  });
  it("clamps to the end of the track", () => {
    const end = { index: 9, point: path[9], distanceM: 1, segmentT: 0 };
    expect(guidanceTarget(path, end, false, 500)).toEqual(path[10]);
  });
});

describe("crossedRemainingKm", () => {
  it("announces each whole km once, going down", () => {
    expect(crossedRemainingKm(3050, 2990)).toBe(3);
    expect(crossedRemainingKm(2990, 2800)).toBeNull();
    expect(crossedRemainingKm(1020, 980)).toBe(1);
  });
  it("ignores the first fix and the final stretch", () => {
    expect(crossedRemainingKm(null, 3000)).toBeNull();
    expect(crossedRemainingKm(900, 400)).toBeNull();
  });
});
