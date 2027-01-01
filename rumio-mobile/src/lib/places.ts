/**
 * Google Places (New) + Routes calls, straight from the phone (no wait for our
 * sleeping free server). Key: EXPO_PUBLIC_GOOGLE_PLACES_API_KEY, restricted to
 * these two APIs and capped with daily quotas in Google Cloud so it stays free.
 *
 * Cost notes (Google's free monthly caps): Nearby Search with ratings, hours,
 * terrace and dogs is "Enterprise + Atmosphere" — 1,000 calls/month free — so a
 * search costs 5 calls and is cached on the phone; the route matrix and
 * a driving route are "Essentials"/"Pro" (10,000 / 5,000 free).
 */

import { readCache, writeCache } from "./apiCache";
import { haversineM, openStateAt, score, WALK_MAX_M, type OpenPeriod, type OpenState, type Place } from "./afterRoute";

const MATRIX_MAX = 30;

const KEY = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY || "";
export const PLACES_ENABLED = !!KEY;

const PLACES_URL = "https://places.googleapis.com/v1/places:searchNearby";
const TEXT_URL = "https://places.googleapis.com/v1/places:searchText";
const MATRIX_URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";
const ROUTE_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";

const PLACE_FIELDS = [
  "id",
  "displayName",
  "primaryType",
  "primaryTypeDisplayName",
  "types",
  "location",
  "rating",
  "userRatingCount",
  "priceLevel",
  "nationalPhoneNumber",
  "googleMapsUri",
  "shortFormattedAddress",
  "outdoorSeating",
  "allowsDogs",
  "currentOpeningHours",
  "utcOffsetMinutes",
  "businessStatus",
  "addressComponents",
]
  .map((f) => `places.${f}`)
  .join(",");

async function post<T>(url: string, body: unknown, fieldMask: string, timeoutMs = 15000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": KEY,
        "X-Goog-FieldMask": fieldMask,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`Google ${res.status}: ${txt.slice(0, 200)}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const PRICE: Record<string, number> = {
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

interface GPlace {
  id: string;
  displayName?: { text: string };
  primaryType?: string;
  primaryTypeDisplayName?: { text: string };
  types?: string[];
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  nationalPhoneNumber?: string;
  googleMapsUri?: string;
  shortFormattedAddress?: string;
  outdoorSeating?: boolean;
  allowsDogs?: boolean;
  currentOpeningHours?: { periods?: OpenPeriod[] };
  utcOffsetMinutes?: number;
  businessStatus?: string;
  addressComponents?: { longText?: string; types?: string[] }[];
}

const component = (g: GPlace, type: string) =>
  g.addressComponents?.find((c) => c.types?.includes(type))?.longText;

export function toPlace(g: GPlace): Place | null {
  if (!g.location) return null;
  return {
    id: g.id,
    name: g.displayName?.text ?? "",
    typeLabel: g.primaryTypeDisplayName?.text,
    primaryType: g.primaryType,
    types: g.types ?? [],
    lat: g.location.latitude,
    lng: g.location.longitude,
    rating: g.rating,
    ratings: g.userRatingCount,
    price: g.priceLevel ? PRICE[g.priceLevel] : undefined,
    phone: g.nationalPhoneNumber,
    mapsUri: g.googleMapsUri,
    address: g.shortFormattedAddress,
    terrace: g.outdoorSeating,
    dogs: g.allowsDogs,
    periods: g.currentOpeningHours ? g.currentOpeningHours.periods ?? [] : undefined,
    utcOffset: g.utcOffsetMinutes,
    operational: !g.businessStatus || g.businessStatus === "OPERATIONAL",
    town: component(g, "locality"),
    province: component(g, "administrative_area_level_2"),
    region: component(g, "administrative_area_level_1"),
  };
}

async function nearby(
  lat: number,
  lng: number,
  radiusM: number,
  types: string[],
  rank: "POPULARITY" | "DISTANCE" = "POPULARITY",
): Promise<Place[]> {
  const r = await post<{ places?: GPlace[] }>(
    PLACES_URL,
    {
      includedTypes: types,
      maxResultCount: 20,
      rankPreference: rank,
      languageCode: "es",
      regionCode: "ES",
      locationRestriction: {
        circle: { center: { latitude: lat, longitude: lng }, radius: Math.min(radiusM, 50000) },
      },
    },
    PLACE_FIELDS,
  );
  return (r.places ?? []).map(toPlace).filter((p): p is Place => !!p);
}

/** Rough radius (m) reachable in `min` minutes on Spanish country roads. */
export const radiusForMinutes = (min: number) => Math.round(Math.min(50000, min * 800));

export interface PlacesSearch {
  places: Place[];
  driveMin: Record<string, { min: number; m: number }>;
  fetchedAt: number;
}

/**
 * Google returns at most 20 places per search, ranked by popularity, so the
 * search is split into groups (somewhere to eat / a beer / a coffee / something
 * sweet) plus one just around you, so a bar 300 m away isn't crowded out by
 * famous ones 20 km away. 5 calls per search; cached on the phone.
 */
const GROUPS: string[][] = [
  ["restaurant", "spanish_restaurant", "bar_and_grill"],
  ["bar", "pub", "wine_bar"],
  ["cafe", "coffee_shop", "cafeteria"],
  ["bakery", "confectionery", "dessert_shop", "chocolate_shop", "ice_cream_shop"],
];
const NEAR_M = 1500;

const cacheKey = (lat: number, lng: number, maxMin: number) =>
  `google:after:${lat.toFixed(3)},${lng.toFixed(3)}:${maxMin}`;

/** The last search for this spot, if any (works with no signal). */
export function cachedSearch(lat: number, lng: number, maxMin: number) {
  return readCache<PlacesSearch>(cacheKey(lat, lng, maxMin));
}

/**
 * Opening hours come for the next 7 days, so an older search still answers
 * "open when I get there?"; refresh after 3 hours for new/closed places.
 */
export const SEARCH_TTL_MS = 3 * 60 * 60 * 1000;

const pending = new Map<string, Promise<unknown>>();

/** Places to eat, drink or have a coffee around (lat,lng), with driving times. */
export function searchAround(lat: number, lng: number, maxMin: number): Promise<PlacesSearch> {
  const key = cacheKey(lat, lng, maxMin);
  const hit = readCache<PlacesSearch>(key);
  if (hit && Date.now() - hit.fetchedAt < SEARCH_TTL_MS) return Promise.resolve(hit);
  // Same search already running (e.g. started at the trailhead): share it, don't pay twice.
  const running = pending.get(key);
  if (running) return running as Promise<PlacesSearch>;
  const p = doSearch(lat, lng, maxMin, key).finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

async function doSearch(lat: number, lng: number, maxMin: number, key: string): Promise<PlacesSearch> {
  const radius = radiusForMinutes(maxMin);
  const lists = await Promise.allSettled([
    ...GROUPS.map((types) => nearby(lat, lng, radius, types)),
    nearby(lat, lng, NEAR_M, GROUPS.flat()),
  ]);
  const ok = lists.filter((l): l is PromiseFulfilledResult<Place[]> => l.status === "fulfilled");
  if (!ok.length) throw (lists[0] as PromiseRejectedResult).reason;
  const byId = new Map<string, Place>();
  for (const l of ok) for (const p of l.value) byId.set(p.id, p);
  const places = [...byId.values()];

  // Real driving times for the best-rated places you'd drive to (walkable ones
  // don't need it; the rest get an estimate). Keeps the matrix ≤ 30 elements so
  // the free monthly allowance is never reached.
  const toDrive = places
    .filter((p) => haversineM({ lat, lng }, p) > WALK_MAX_M)
    .sort((a, b) => score(b) - score(a))
    .slice(0, MATRIX_MAX);
  const driveMin = await driveMatrix({ lat, lng }, toDrive).catch(() => ({}));
  const result: PlacesSearch = { places, driveMin, fetchedAt: Date.now() };
  writeCache(key, result);
  return result;
}

export interface TextSearch {
  places: Place[];
  fetchedAt: number;
}

/**
 * "¿Dónde lo tomo?": where to find one typical thing (ochíos, queso payoyo)
 * near you. Text search by name; if Google barely knows it, a second one for
 * the kind of shop (`fallback`). Only when you ask; cached for 3 hours.
 */
export function searchFor(
  query: string,
  lat: number,
  lng: number,
  maxMin: number,
  fallback?: string,
): Promise<TextSearch> {
  const key = textKey(query, lat, lng, maxMin);
  const hit = readCache<TextSearch>(key);
  if (hit && Date.now() - hit.fetchedAt < SEARCH_TTL_MS) return Promise.resolve(hit);
  const running = pending.get(key) as Promise<TextSearch> | undefined;
  if (running) return running;
  const p = (async () => {
    let places = await textSearch(query, lat, lng, maxMin);
    if (fallback && places.length < 3) {
      const more = await textSearch(fallback, lat, lng, maxMin).catch(() => []);
      const ids = new Set(places.map((x) => x.id));
      places = [...places, ...more.filter((x) => !ids.has(x.id))];
    }
    const out: TextSearch = { places, fetchedAt: Date.now() };
    writeCache(key, out);
    return out;
  })().finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

const textKey = (query: string, lat: number, lng: number, maxMin: number) =>
  `google:text:${query.toLowerCase()}:${lat.toFixed(2)},${lng.toFixed(2)}:${maxMin}`;

async function textSearch(query: string, lat: number, lng: number, maxMin: number): Promise<Place[]> {
  const r = await post<{ places?: GPlace[] }>(
    TEXT_URL,
    {
      textQuery: query,
      pageSize: 20,
      languageCode: "es",
      regionCode: "ES",
      locationBias: {
        circle: { center: { latitude: lat, longitude: lng }, radius: radiusForMinutes(maxMin) },
      },
    },
    PLACE_FIELDS,
  );
  // The bias isn't a limit: drop what's clearly beyond your driving range.
  const radius = radiusForMinutes(maxMin) * 1.2;
  return (r.places ?? []).map(toPlace).filter((x): x is Place => !!x && haversineM({ lat, lng }, x) <= radius);
}

/** The last search for this thing around here, if any. */
export function cachedSearchFor(query: string, lat: number, lng: number, maxMin: number) {
  return readCache<TextSearch>(textKey(query, lat, lng, maxMin));
}

interface MatrixEl {
  originIndex?: number;
  destinationIndex?: number;
  duration?: string;
  distanceMeters?: number;
  condition?: string;
}

const latLng = (lat: number, lng: number) => ({
  waypoint: { location: { latLng: { latitude: lat, longitude: lng } } },
});

/** Driving minutes from one origin to every place (one matrix call, ≤ 625 elements). */
export async function driveMatrix(
  origin: { lat: number; lng: number },
  places: { id: string | number; lat: number; lng: number }[],
  departAt?: Date,
): Promise<Record<string, { min: number; m: number }>> {
  const dest = places.slice(0, MATRIX_MAX);
  if (!dest.length) return {};
  const els = await post<MatrixEl[]>(
    MATRIX_URL,
    {
      origins: [latLng(origin.lat, origin.lng)],
      destinations: dest.map((p) => latLng(p.lat, p.lng)),
      travelMode: "DRIVE",
      // A future departure gets the traffic Google predicts for that hour.
      ...(departAt
        ? { routingPreference: "TRAFFIC_AWARE", departureTime: departAt.toISOString() }
        : { routingPreference: "TRAFFIC_UNAWARE" }),
    },
    "originIndex,destinationIndex,duration,distanceMeters,condition",
    20000,
  );
  const out: Record<string, { min: number; m: number }> = {};
  for (const e of Array.isArray(els) ? els : []) {
    if (e.condition !== "ROUTE_EXISTS" || e.destinationIndex == null) continue;
    const p = dest[e.destinationIndex];
    if (!p) continue;
    out[String(p.id)] = { min: Math.max(1, Math.round(parseSeconds(e.duration) / 60)), m: e.distanceMeters ?? 0 };
  }
  return out;
}

export function parseSeconds(d?: string): number {
  if (!d) return 0;
  const n = parseFloat(d.replace(/s$/, ""));
  return Number.isFinite(n) ? n : 0;
}

export interface DriveTime {
  min: number;
  km: number;
  at: number;
}

const driveKey = (from: { lat: number; lng: number }, to: { lat: number; lng: number }, at?: number) =>
  `google:drive:${from.lat.toFixed(2)},${from.lng.toFixed(2)}>${to.lat.toFixed(4)},${to.lng.toFixed(4)}${at ? `@${at}` : ""}`;

/**
 * Driving time (with traffic) from where you are to the trailhead: now, or
 * leaving at `departAt` (Google's predicted traffic for that day and hour).
 */
export function driveTime(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  departAt?: Date,
): Promise<DriveTime> {
  // Leaving within a few minutes is "now"; future times go in 15-minute slots.
  const future = departAt && departAt.getTime() > Date.now() + 5 * 60_000;
  const slot = future ? Math.round(departAt!.getTime() / 900_000) * 900_000 : undefined;
  // Moving a couple of km or a quarter of an hour doesn't change the answer.
  const key = driveKey(from, to, slot);
  const hit = readCache<DriveTime>(key);
  if (hit && (slot || Date.now() - hit.at < 15 * 60_000)) return Promise.resolve(hit);
  // The route screen and the day plan ask at the same time: one call.
  const running = pending.get(key) as Promise<DriveTime> | undefined;
  if (running) return running;
  const p = fetchDrive(from, to, slot, key).finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

async function fetchDrive(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  slot: number | undefined,
  key: string,
): Promise<DriveTime> {
  const r = await post<{ routes?: { duration?: string; distanceMeters?: number }[] }>(
    ROUTE_URL,
    {
      origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
      destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
      travelMode: "DRIVE",
      routingPreference: "TRAFFIC_AWARE",
      ...(slot ? { departureTime: new Date(slot).toISOString() } : {}),
      languageCode: "es",
      units: "METRIC",
    },
    "routes.duration,routes.distanceMeters",
  );
  const route = r.routes?.[0];
  if (!route) throw new Error("no route");
  const out: DriveTime = {
    min: Math.max(1, Math.round(parseSeconds(route.duration) / 60)),
    km: Math.round((route.distanceMeters ?? 0) / 100) / 10,
    at: Date.now(),
  };
  writeCache(key, out);
  return out;
}

/** Minutes to park, put the boots on and get going. */
export const READY_MIN = 10;

/**
 * When to leave to start walking at `startAt`: drive time with the traffic
 * predicted for that hour, plus a few minutes to get ready at the car park.
 */
export async function leaveAt(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  startAt: Date,
): Promise<{ leave: Date; drive: DriveTime; predicted: boolean }> {
  const rough = cachedDriveTime(from, to) ?? (await driveTime(from, to));
  const guess = new Date(startAt.getTime() - (rough.min + READY_MIN) * 60_000);
  const predicted = guess.getTime() > Date.now() + 5 * 60_000;
  const drive = predicted ? await driveTime(from, to, guess) : rough;
  return { leave: leaveRough(startAt, drive.min), drive, predicted };
}

/** When to leave for a drive of `min`, rounded down to 5 minutes: "sal a las 8:40", not 8:43. */
export function leaveRough(startAt: Date, min: number): Date {
  const leave = new Date(startAt.getTime() - (min + READY_MIN) * 60_000);
  leave.setMinutes(Math.floor(leave.getMinutes() / 5) * 5, 0, 0);
  return leave;
}

/** Last known driving time for a trailhead from roughly here (shown with no signal). */
export function cachedDriveTime(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  return readCache<DriveTime>(driveKey(from, to));
}

// ---------------------------------------------------------------------------
// Vets (for the dogs): saved when you plan, so they're there with no signal.
// ---------------------------------------------------------------------------

export interface VetSearch {
  places: Place[];
  driveMin: Record<string, { min: number; m: number }>;
  fetchedAt: number;
}

const vetKey = (lat: number, lng: number) => `google:vets:${lat.toFixed(2)},${lng.toFixed(2)}`;
/** Opening hours come for 7 days: a 3-day-old search still answers. */
const VET_TTL_MS = 3 * 24 * 60 * 60 * 1000;

export function cachedVets(lat: number, lng: number): VetSearch | undefined {
  return readCache<VetSearch>(vetKey(lat, lng));
}

/**
 * Vets near the route: the nearest ones (by distance, 40 km) plus emergency /
 * 24 h ones, with driving times. 2–3 calls; cached for 3 days per area.
 */
export function vetsNear(lat: number, lng: number): Promise<VetSearch> {
  const key = vetKey(lat, lng);
  const hit = readCache<VetSearch>(key);
  if (hit && Date.now() - hit.fetchedAt < VET_TTL_MS) return Promise.resolve(hit);
  const running = pending.get(key) as Promise<VetSearch> | undefined;
  if (running) return running;
  const p = (async () => {
    const [near, urgent] = await Promise.allSettled([
      nearby(lat, lng, 40000, ["veterinary_care"], "DISTANCE"),
      textSearch("urgencias veterinarias 24 horas", lat, lng, 60),
    ]);
    if (near.status === "rejected" && urgent.status === "rejected") throw near.reason;
    const byId = new Map<string, Place>();
    for (const l of [near, urgent]) if (l.status === "fulfilled") for (const x of l.value) byId.set(x.id, x);
    const places = [...byId.values()].filter((x) => x.operational);
    const closest = [...places].sort((a, b) => haversineM({ lat, lng }, a) - haversineM({ lat, lng }, b)).slice(0, 15);
    const driveMin = await driveMatrix({ lat, lng }, closest).catch(() => ({}));
    const out: VetSearch = { places, driveMin, fetchedAt: Date.now() };
    writeCache(key, out);
    return out;
  })().finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

export interface VetOption {
  place: Place;
  open: OpenState;
  /** Driving minutes (real if known, else estimated from distance). */
  min: number;
  estimated: boolean;
  urgent: boolean;
}

/**
 * Vets ranked for an emergency at `at`: open ones first (24 h / emergency
 * services ahead when equally close), then by driving time. Pure (tested).
 */
export function rankVets(s: VetSearch, origin: { lat: number; lng: number }, at: Date, max = 5): VetOption[] {
  const opts = s.places.map((place) => {
    const real = s.driveMin[place.id];
    const km = haversineM(origin, place) / 1000;
    const urgent = /24\s*h|urgenc|emergenc/i.test(`${place.name} ${place.typeLabel ?? ""}`) || (!!place.periods?.length && place.periods.some((p) => !p.close));
    return { place, open: openStateAt(place, at), min: real ? real.min : Math.round(km * 1.4 + 3), estimated: !real, urgent };
  });
  const rank = (o: VetOption) => (o.open.kind === "open" ? 0 : o.open.kind === "unknown" ? 1 : o.open.kind === "opensLater" ? 2 : 3);
  return opts
    .sort((a, b) => rank(a) - rank(b) || a.min - (a.urgent ? 10 : 0) - (b.min - (b.urgent ? 10 : 0)))
    .slice(0, max);
}
