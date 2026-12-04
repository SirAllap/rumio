import { beforeAll, describe, expect, it } from "vitest";

import { setLanguage } from "./i18n";
import { estimateDriveMin, idealStart, tripAdvice } from "./tripTiming";
import { sunriseUtc, sunsetUtc } from "./navigation";

// Grazalema area; tests run with TZ=Europe/Madrid.
const lat = 36.76;
const lng = -5.37;
const at = (s: string) => new Date(s);
const hm = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;

beforeAll(() => setLanguage("es"));

describe("sun", () => {
  it("sunrise and sunset in early December in Cádiz", () => {
    const day = at("2026-12-04T12:00:00+01:00");
    expect(hm(sunriseUtc(lat, lng, day)!)).toMatch(/^8:[0-3]\d$/);
    expect(hm(sunsetUtc(lat, lng, day)!)).toMatch(/^18:0\d$|^17:5\d$/);
  });
});

describe("tripAdvice", () => {
  it("friday 16:00, 3 h away: no time today, leave tomorrow morning", () => {
    const a = tripAdvice({
      now: at("2026-12-04T16:00:00+01:00"),
      driveMin: 180,
      driveTomorrowMin: 170,
      walkMin: 240,
      lat,
      lng,
    });
    expect(a.when).toBe("tomorrow");
    expect(a.text).toContain("Hoy ya no da tiempo");
    expect(a.text).toContain("sábado");
    // Winter: start after the sun is well up (≈ 9:00).
    expect(hm(a.start)).toBe("9:00");
    expect(hm(a.leave)).toBe("6:00"); // 9:00 − 170 − 10 = 6:00
  });

  it("friday 10:00, 40 min away, 3 h walk: fits today", () => {
    const a = tripAdvice({ now: at("2026-12-04T10:00:00+01:00"), driveMin: 40, walkMin: 180, lat, lng });
    expect(a.when).toBe("today");
    expect(a.text).toMatch(/Da tiempo hoy: empiezas a las 10:50/);
  });

  it("early in the morning it says when to leave, not 'now'", () => {
    const a = tripAdvice({ now: at("2026-12-04T05:00:00+01:00"), driveMin: 60, walkMin: 120, lat, lng });
    expect(a.when).toBe("today");
    expect(hm(a.start)).toBe("9:00");
    expect(hm(a.leave)).toBe("7:50");
    expect(a.text).toContain("sal a las 7:50");
  });

  it("a walk longer than the daylight says so", () => {
    const a = tripAdvice({ now: at("2026-12-04T18:00:00+01:00"), driveMin: 30, walkMin: 11 * 60, lat, lng });
    expect(a.text).toContain("acabarías de noche");
  });

  it("five hours away is not a day trip", () => {
    const a = tripAdvice({ now: at("2026-12-04T16:00:00+01:00"), driveMin: 300, walkMin: 120, lat, lng });
    expect(a.text).toContain("dormir");
  });

  it("idealStart waits for light in summer only when needed", () => {
    expect(hm(idealStart(at("2026-07-04T12:00:00+02:00"), lat, lng))).toBe("9:00");
  });

  it("estimate: roads are longer than the straight line", () => {
    expect(estimateDriveMin(70)).toBe(78);
  });
});
