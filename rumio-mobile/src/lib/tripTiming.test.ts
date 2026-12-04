import { beforeAll, describe, expect, it } from "vitest";

import { setLanguage } from "./i18n";
import { estimateDriveMin, idealStart, tripAdvice, tripWorth, withStops } from "./tripTiming";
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
  it("friday 16:00, 1 h 40 away: no time today, leave tomorrow with a stop", () => {
    const a = tripAdvice({
      now: at("2026-12-04T16:00:00+01:00"),
      driveMin: 100,
      driveTomorrowMin: 95,
      walkMin: 240,
      lat,
      lng,
    });
    expect(a.worth).toBe("ok");
    expect(a.when).toBe("tomorrow");
    expect(a.text).toContain("Hoy ya no da tiempo");
    expect(a.text).toContain("sábado");
    // Winter: start after the sun is well up (≈ 9:00).
    expect(hm(a.start)).toBe("9:00");
    // 9:00 − (95 + 15 stop) − 10 ready = 7:00
    expect(hm(a.leave)).toBe("7:00");
    expect(a.text).toContain("con una parada");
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

  it("beyond how far you usually go: a weekend away", () => {
    const a = tripAdvice({ now: at("2026-12-04T16:00:00+01:00"), driveMin: 150, walkMin: 300, lat, lng });
    expect(a.worth).toBe("far");
    expect(a.text).toContain("Más lejos de lo que soléis ir (2 h)");
  });

  it("El Balsón: 3 h 54 by car for 27 min walking is not worth it", () => {
    const a = tripAdvice({ now: at("2026-12-04T16:38:00+01:00"), driveMin: 234, walkMin: 27, lat, lng, maxDriveMin: 240 });
    expect(a.worth).toBe("short");
    expect(a.text).toBe("No compensa: 3 h 54 min de coche para 27 min andando");
  });

  it("idealStart waits for light in summer only when needed", () => {
    expect(hm(idealStart(at("2026-07-04T12:00:00+02:00"), lat, lng))).toBe("9:00");
  });

  it("worth rule: ¾ of the walk each way, half an hour always fine, emblematic routes up to the limit", () => {
    const w = (driveMin: number, walkMin: number, featured = false) =>
      tripWorth({ driveMin, walkMin, featured, maxDriveMin: 120 });
    expect(w(30, 27)).toBe("ok");
    expect(w(45, 27)).toBe("short");
    expect(w(67, 90)).toBe("ok");
    expect(w(75, 90)).toBe("short");
    expect(w(120, 160)).toBe("ok");
    expect(w(121, 400)).toBe("far");
    expect(w(110, 60, true)).toBe("ok"); // Caminito del Rey
  });

  it("stops: 15 min every 1 h 30 at the wheel", () => {
    expect(withStops(80)).toBe(80);
    expect(withStops(95)).toBe(110);
    expect(withStops(190)).toBe(220);
  });

  it("estimate: roads are longer than the straight line", () => {
    expect(estimateDriveMin(70)).toBe(78);
  });
});
