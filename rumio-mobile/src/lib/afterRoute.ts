/**
 * "¿Y ahora qué?" — what to do once the walk is over: eat, a beer with
 * something to nibble, or a coffee with the local pastry, depending on the time
 * you'll get there. Pure logic (no network) so it can be tested: the Google
 * calls live in places.ts.
 */

export type Slot = "breakfast" | "lunch" | "afternoon" | "dinner" | "late";
export type Kind = "eat" | "tapas" | "coffee";

export interface OpenPoint {
  date?: { year: number; month: number; day: number };
  day?: number;
  hour?: number;
  minute?: number;
}
export interface OpenPeriod {
  open: OpenPoint;
  close?: OpenPoint;
}

export interface Place {
  id: string;
  name: string;
  typeLabel?: string;
  primaryType?: string;
  types: string[];
  lat: number;
  lng: number;
  rating?: number;
  ratings?: number;
  price?: number; // 1–4 (€ … €€€€)
  phone?: string;
  mapsUri?: string;
  address?: string;
  terrace?: boolean;
  dogs?: boolean;
  /** Next 7 days of opening periods (incl. holidays), place-local time. */
  periods?: OpenPeriod[];
  /** Place's UTC offset in minutes (Spain: 60 or 120). */
  utcOffset?: number;
  operational: boolean;
  /** Town ("Cazorla"), province ("Jaén") and region, from Google's address. */
  town?: string;
  province?: string;
  region?: string;
}

/** Minutes of the day, in the place's local time. */
const hm = (h: number, m = 0) => h * 60 + m;

/** Lunch kitchens: you need to arrive before this to eat (16:30). */
export const LUNCH_FROM = hm(12, 30);
export const LUNCH_LAST = hm(16, 30);
/** From here a late lunch is risky: call first. */
export const LUNCH_RISKY = hm(16, 0);
export const DINNER_FROM = hm(20, 0);
export const DINNER_LAST = hm(23, 0);

/** Which part of the day an arrival falls in (minutes since local midnight). */
export function slotAt(min: number): Slot {
  if (min < LUNCH_FROM) return min < hm(5) ? "late" : "breakfast";
  if (min < LUNCH_LAST) return "lunch";
  if (min < DINNER_FROM) return "afternoon";
  if (min < DINNER_LAST) return "dinner";
  return "late";
}

/** What kinds of place make sense in each part of the day, best first. */
export function kindsFor(slot: Slot): Kind[] {
  switch (slot) {
    case "breakfast":
      return ["coffee", "tapas"];
    case "lunch":
      return ["eat", "tapas", "coffee"];
    case "afternoon":
      return ["tapas", "coffee"];
    case "dinner":
      return ["eat", "tapas"];
    case "late":
      return ["tapas", "coffee"];
  }
}

/** Google place types (Table A) searched for each kind. */
export const KIND_TYPES: Record<Kind, string[]> = {
  eat: ["restaurant", "spanish_restaurant", "bar_and_grill"],
  tapas: ["bar", "pub", "wine_bar", "bar_and_grill"],
  coffee: [
    "cafe",
    "coffee_shop",
    "cafeteria",
    "bakery",
    "confectionery",
    "dessert_shop",
    "chocolate_shop",
    "ice_cream_shop",
  ],
};

const RESTAURANT_TYPES = new Set(["restaurant", "spanish_restaurant", "bar_and_grill"]);
const TAPAS_TYPES = new Set(["bar", "pub", "wine_bar", "bar_and_grill"]);
const COFFEE_TYPES = new Set(KIND_TYPES.coffee);

/** Which kinds a place fits (a bar_and_grill is both somewhere to eat and to have a beer). */
export function kindsOf(p: Place): Kind[] {
  const prim = p.primaryType;
  // Google tags supermarkets, petrol stations, hotels or campsites with
  // "bakery" or "restaurant" as secondary types: judge by what the place IS.
  if (prim && !FOODISH.test(prim)) return [];
  const all = [prim, ...p.types].filter(Boolean) as string[];
  const isEat = (t: string) => RESTAURANT_TYPES.has(t) || t.endsWith("_restaurant");
  const out: Kind[] = [];
  if (all.some(isEat)) out.push("eat");
  if (all.some((t) => TAPAS_TYPES.has(t))) out.push("tapas");
  if (all.some((t) => COFFEE_TYPES.has(t))) out.push("coffee");
  return out;
}

/** Primary types of places where you eat or drink. */
const FOODISH =
  /(^|_)(restaurant|bar|pub|cafe|coffee_shop|cafeteria|bakery|confectionery|dessert_shop|chocolate_shop|ice_cream_shop|tea_house|deli|food_court|bistro|diner|brewery|winery|sandwich_shop|candy_store|pastry_shop|juice_shop|steak_house|tapas)($|_)/;

/** A Date as the place's local wall-clock (a Date whose UTC fields are local). */
function localWall(at: Date, utcOffset = -at.getTimezoneOffset()): Date {
  return new Date(at.getTime() + utcOffset * 60_000);
}

/** Minutes since local midnight of `at`, for a place (or the phone). */
export function localMinutes(at: Date, utcOffset?: number): number {
  const w = localWall(at, utcOffset);
  return w.getUTCHours() * 60 + w.getUTCMinutes();
}

/** Absolute minutes for a Google opening point, in the place's wall-clock (UTC fields). */
function pointWall(p: OpenPoint, ref: Date): number | null {
  if (p.hour == null) return null;
  let base: number;
  if (p.date) {
    base = Date.UTC(p.date.year, p.date.month - 1, p.date.day);
  } else if (p.day != null) {
    // No date: the next occurrence of that weekday from ref's local day.
    const refDay = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate());
    const diff = (p.day - ref.getUTCDay() + 7) % 7;
    base = refDay + diff * 86_400_000;
  } else return null;
  return base / 60_000 + p.hour * 60 + (p.minute ?? 0);
}

export type OpenState =
  | { kind: "open"; closesAt: number | null; minsLeft: number | null }
  | { kind: "opensLater"; opensAt: number; inMins: number }
  | { kind: "closed" }
  | { kind: "unknown" };

/**
 * Whether the place is open when you get there. Times are minutes since local
 * midnight of the arrival day (closesAt may exceed 1440 when it closes after
 * midnight). Uses Google's current hours, which include holidays.
 */
export function openStateAt(p: Place, arrival: Date): OpenState {
  if (!p.periods) return { kind: "unknown" };
  if (p.periods.length === 0) return { kind: "closed" };
  const wall = localWall(arrival, p.utcOffset);
  const now = wall.getTime() / 60_000;
  const midnight = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate()) / 60_000;
  let nextOpen: number | null = null;
  for (const per of p.periods) {
    const o = pointWall(per.open, wall);
    if (o == null) continue;
    // Always open (24 h): Google sends an open point with no close.
    if (!per.close) return { kind: "open", closesAt: null, minsLeft: null };
    let c = pointWall(per.close, wall);
    if (c == null) continue;
    if (c <= o) c += 7 * 24 * 60; // weekday-only points wrapping the week
    if (o <= now && now < c) {
      return { kind: "open", closesAt: c - midnight, minsLeft: Math.round(c - now) };
    }
    if (o > now && (nextOpen == null || o < nextOpen)) nextOpen = o;
  }
  // Only useful if it opens later the same day (e.g. dinner at 20:00).
  if (nextOpen != null && nextOpen - midnight < 24 * 60) {
    return { kind: "opensLater", opensAt: nextOpen - midnight, inMins: Math.round(nextOpen - now) };
  }
  return { kind: "closed" };
}

/**
 * Rating that weighs how many people rated it: a 4.5 with 900 reviews beats a
 * 4.9 with 7. Bayesian average towards a prior of 4.0 worth 25 reviews.
 */
export function score(p: Place): number {
  const n = p.ratings ?? 0;
  const r = p.rating ?? 0;
  const PRIOR = 4.0;
  const WEIGHT = 25;
  if (!n || !r) return PRIOR - 0.5;
  return (r * n + PRIOR * WEIGHT) / (n + WEIGHT);
}

export interface Suggestion {
  place: Place;
  kinds: Kind[];
  /** Minutes to get there (walking if `walk`, else driving). */
  travelMin: number;
  walk: boolean;
  distanceM: number;
  arrival: Date;
  open: OpenState;
  /** You can eat but it's late: call to check the kitchen. */
  callFirst: boolean;
  /** Closes within 45 min of your arrival. */
  closingSoon: boolean;
  /** Has a terrace or lets dogs in (the owner goes with his dogs). */
  dogFriendly: boolean | null;
}

export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Walking minutes for a straight-line distance (streets ~1.3× longer, 4.5 km/h). */
export function walkMinutes(m: number): number {
  return Math.max(1, Math.round((m * 1.3) / 75));
}
/** Up to this, it's offered on foot (about 15 minutes). */
export const WALK_MAX_M = 900;

export function dogFriendly(p: Place): boolean | null {
  if (p.terrace || p.dogs) return true;
  // No terrace (and dogs not known to be welcome inside): not for today.
  if (p.terrace === false) return false;
  return null;
}

export interface BuildOptions {
  origin: { lat: number; lng: number };
  /** When you're ready to go (finish time). */
  readyAt: Date;
  /** Driving minutes by place id (from the route matrix); missing → estimated. */
  driveMin: Record<string, { min: number; m: number }>;
  maxDriveMin: number;
  /** Only places with a terrace or that allow dogs (unknown ones still shown, last). */
  withDogs: boolean;
  /**
   * Looking for something specific (a local sweet, a cheese): any kind of
   * place that sells it counts — shops too — at any time of day, and the
   * terrace filter doesn't apply (you buy it and go).
   */
  anyKind?: boolean;
}

/**
 * Turn raw places into what to show: reachable within the limit, open when you
 * arrive (or opening soon), fitting the part of the day, best rated first.
 */
export function buildSuggestions(places: Place[], o: BuildOptions): Suggestion[] {
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  for (const p of places) {
    if (seen.has(p.id) || !p.operational) continue;
    seen.add(p.id);
    const straight = haversineM(o.origin, p);
    const walk = straight <= WALK_MAX_M;
    const drive = o.driveMin[p.id];
    const travelMin = walk
      ? walkMinutes(straight)
      : drive
        ? drive.min
        : Math.round((straight * 1.4) / 1000 / 0.8); // ~48 km/h on mountain roads
    if (!walk && travelMin > o.maxDriveMin) continue;
    const arrival = new Date(o.readyAt.getTime() + travelMin * 60_000);
    const open = openStateAt(p, arrival);
    const df = dogFriendly(p);
    if (o.withDogs && !o.anyKind && df === false) continue;
    const kinds = kindsOf(p);
    if (!kinds.length && !o.anyKind) continue;
    const arrMin = localMinutes(arrival, p.utcOffset);
    const slot = slotAt(arrMin);
    const wanted = kindsFor(slot);
    if (!o.anyKind && !kinds.some((k) => wanted.includes(k)) && open.kind !== "opensLater") continue;
    // Closed all day for your arrival → useless today.
    if (open.kind === "closed") continue;
    // Opens later only matters if it's soon (dinner at 20:30 when you finish at 17:30).
    if (open.kind === "opensLater" && open.inMins > 180) continue;
    const eats = kinds.includes("eat");
    const callFirst =
      eats && slot === "lunch" && arrMin >= LUNCH_RISKY && open.kind === "open";
    const closingSoon = open.kind === "open" && open.minsLeft != null && open.minsLeft <= 45;
    // Arriving with under 15 min left isn't worth the trip.
    if (open.kind === "open" && open.minsLeft != null && open.minsLeft < 15) continue;
    out.push({
      place: p,
      kinds,
      travelMin,
      walk,
      distanceM: drive?.m ?? Math.round(straight),
      arrival,
      open,
      callFirst,
      closingSoon,
      dogFriendly: df,
    });
  }
  const slot = slotAt(localMinutes(o.readyAt));
  const best = kindsFor(slot)[0];
  return out.sort((a, b) => rank(b, o.withDogs, best) - rank(a, o.withDogs, best));
}

/**
 * The town you're at (or nearest to): that of the nearest place Google knows,
 * so "lo típico" is Cazorla's when you finish in Cazorla. Its comarca's
 * specialities still apply up to 20 km away (a trailhead in the sierra);
 * further than that, only the province counts.
 */
export function whereAt(
  places: Place[],
  origin: { lat: number; lng: number },
): { town?: string; province?: string; region?: string; km?: number } | null {
  let best: Place | null = null;
  let bestD = Infinity;
  for (const p of places) {
    if (!p.town && !p.province) continue;
    const d = haversineM(origin, p);
    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }
  if (!best) return null;
  const km = Math.round(bestD / 100) / 10;
  return bestD <= 20000
    ? { town: best.town, province: best.province, region: best.region, km }
    : { province: best.province, region: best.region, km };
}

function rank(s: Suggestion, withDogs: boolean, best: Kind): number {
  let v = score(s.place);
  if (s.kinds.includes(best)) v += 0.3; // lunch time: restaurants before pastry shops
  if (s.open.kind === "opensLater") v -= 1.5; // open now first
  if (s.open.kind === "unknown") v -= 0.6; // unverified hours below known ones
  if (withDogs && s.dogFriendly === null) v -= 0.4; // unknown terrace after known ones
  if (withDogs && s.place.dogs === true) v += 0.15; // explicitly welcomes dogs
  if (s.closingSoon) v -= 0.2;
  v -= Math.min(s.travelMin, 60) / 200; // nearer wins on ties
  return v;
}

/** Short Spanish headline explaining what fits when you finish. */
export function slotHeadline(slot: Slot): { es: string; en: string } {
  switch (slot) {
    case "breakfast":
      return {
        es: "Hora de desayuno o almuerzo: un café, una tostada o algo dulce.",
        en: "Breakfast time: a coffee, toast or something sweet.",
      };
    case "lunch":
      return { es: "Hora de comer.", en: "Lunch time." };
    case "afternoon":
      return {
        es: "A esta hora casi todas las cocinas han cerrado: una cerveza con algo de picar o un café con un dulce.",
        en: "Most kitchens are closed by now: a beer with something to nibble or a coffee with a pastry.",
      };
    case "dinner":
      return { es: "Hora de cenar o de tapas.", en: "Dinner or tapas time." };
    case "late":
      return {
        es: "Es tarde: lo que queda abierto.",
        en: "It's late: what's still open.",
      };
  }
}

/** What to ask for when calling: "mesa en terraza para 2 con 2 perros". */
export function partyAsk(people: number, dogs: number): { es: string; en: string } | null {
  if (people <= 1 && dogs <= 0) return null;
  const pe = Math.max(1, people);
  if (dogs > 0) {
    const d = dogs === 1 ? "1 perro" : `${dogs} perros`;
    const de = dogs === 1 ? "1 dog" : `${dogs} dogs`;
    return { es: `Pide mesa en terraza para ${pe} con ${d}.`, en: `Ask for a terrace table for ${pe} with ${de}.` };
  }
  return { es: `Mesa para ${pe}.`, en: `Table for ${pe}.` };
}

export function minutesToClock(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
