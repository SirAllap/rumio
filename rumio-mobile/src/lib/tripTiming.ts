/**
 * "¿Me da tiempo hoy?" for a route seen from where you are now: drive there,
 * get ready, walk it (with breaks) and be back at the car before dark. When it
 * doesn't fit today, when to leave tomorrow to start at a sensible hour, with
 * the traffic Google predicts for tomorrow morning.
 */

import { clock } from "./dayPlan";
import { tx } from "./i18n";
import { sunriseUtc, sunsetUtc } from "./navigation";

/** Parking, boots on, going. */
export const READY_MIN = 10;
/** Back at the car at least this long before sunset. */
export const DARK_MARGIN_MIN = 15;
/** Earliest start that's reasonable for a day out (local time). */
export const START_HOUR = 9;

export interface TripInput {
  now: Date;
  /** Driving minutes from here, leaving now. */
  driveMin: number;
  /** Driving minutes leaving tomorrow morning (predicted traffic), if known. */
  driveTomorrowMin?: number;
  /** Walking time including breaks. */
  walkMin: number;
  lat: number;
  lng: number;
}

export interface TripAdvice {
  when: "today" | "tomorrow";
  /** Leave home (or wherever you are). */
  leave: Date;
  /** Start walking. */
  start: Date;
  /** Back at the car. */
  end: Date;
  sunset: Date | null;
  text: string;
}

const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);
const floor5 = (d: Date) => {
  const out = new Date(d);
  out.setMinutes(Math.floor(out.getMinutes() / 5) * 5, 0, 0);
  return out;
};

/** A good time to start walking on ``day``: 9:00, or later if the sun isn't up. */
export function idealStart(day: Date, lat: number, lng: number): Date {
  const start = new Date(day);
  start.setHours(START_HOUR, 0, 0, 0);
  const rise = sunriseUtc(lat, lng, start);
  if (rise) {
    const light = addMin(rise, 30);
    if (light > start) {
      start.setTime(light.getTime());
      start.setMinutes(Math.ceil(start.getMinutes() / 15) * 15, 0, 0);
    }
  }
  return start;
}

/** Beyond this much driving each way it isn't a day trip any more. */
export const DAY_TRIP_MAX_DRIVE_MIN = 4 * 60;

export function tripAdvice(o: TripInput): TripAdvice {
  const today = o.now;
  const sunsetToday = sunsetUtc(o.lat, o.lng, today);
  // Today: leave now (or later if it's still too early to start walking).
  const earliest = idealStart(today, o.lat, o.lng);
  const arrive = addMin(today, o.driveMin + READY_MIN);
  const start = arrive > earliest ? arrive : earliest;
  const end = addMin(start, o.walkMin);
  if (sunsetToday && end.getTime() <= sunsetToday.getTime() - DARK_MARGIN_MIN * 60_000) {
    const leave = start > arrive ? floor5(addMin(start, -(o.driveMin + READY_MIN))) : today;
    const text =
      start > arrive
        ? tx(
            `Today: leave at ${clock(leave)}, start at ${clock(start)}, done by ${clock(end)}`,
            `Hoy: sal a las ${clock(leave)}, empiezas a las ${clock(start)} y acabas sobre las ${clock(end)}`,
          )
        : tx(
            `There's time today: start at ${clock(start)}, done by ${clock(end)} (sunset ${clock(sunsetToday)})`,
            `Da tiempo hoy: empiezas a las ${clock(start)} y acabas sobre las ${clock(end)} (anochece ${clock(sunsetToday)})`,
          );
    return { when: "today", leave, start, end, sunset: sunsetToday, text };
  }
  // Tomorrow, at a sensible hour, with tomorrow morning's traffic when known.
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tStart = idealStart(tomorrow, o.lat, o.lng);
  const drive = o.driveTomorrowMin ?? o.driveMin;
  const leave = floor5(addMin(tStart, -(drive + READY_MIN)));
  const tEnd = addMin(tStart, o.walkMin);
  const sunset = sunsetUtc(o.lat, o.lng, tomorrow);
  const day = tomorrow.toLocaleDateString(tx("en-GB", "es-ES"), { weekday: "long" });
  if (drive > DAY_TRIP_MAX_DRIVE_MIN) {
    const text = tx("Too far for a day trip: plan a night there", "Lejos para ir y volver en el día: mejor dormir por allí");
    return { when: "tomorrow", leave, start: tStart, end: tEnd, sunset, text };
  }
  const late = sunset && tEnd.getTime() > sunset.getTime() - DARK_MARGIN_MIN * 60_000;
  const text = late
    ? tx(
        `Too long for one day's light: even starting at ${clock(tStart)} you'd finish after dark`,
        `Demasiado larga para las horas de luz: aun empezando a las ${clock(tStart)} acabarías de noche`,
      )
    : tx(
        `No time today. Tomorrow (${day}): leave at ${clock(leave)} to start at ${clock(tStart)}`,
        `Hoy ya no da tiempo. Mañana (${day}): sal a las ${clock(leave)} para empezar a las ${clock(tStart)}`,
      );
  return { when: "tomorrow", leave, start: tStart, end: tEnd, sunset, text };
}

/** Rough driving time when Google can't be asked: roads ≈ 1.3× the straight line at 70 km/h. */
export function estimateDriveMin(straightKm: number): number {
  return Math.max(1, Math.round(((straightKm * 1.3) / 70) * 60));
}
