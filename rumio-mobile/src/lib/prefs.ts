import { File, Paths } from "expo-file-system";

import { newDog, parseDogs, type Dog } from "./dogs";
import { applyThemePref, type ThemePref } from "./darkMode";
import { detectLanguage, setLanguage, type Lang } from "./i18n";
import { parseMapLayer, setMapLayerValue, type MapLayer } from "./mapLayer";
import { setPaceValue } from "./format";
import { setUnits, type Units } from "./units";

/**
 * User preferences, kept in a small JSON file in the document directory (same
 * approach as recording drafts) and applied at startup. Never throws: a missing
 * or unreadable file just means the defaults.
 */
export interface Prefs {
  /** "auto" follows the phone's language. */
  language: Lang | "auto";
  units: Units;
  /** Colour theme; "auto" follows the phone. */
  theme: ThemePref;
  /** Spoken alerts while following a route (off by default). */
  voice: boolean;
  /** Distance from the track (m) that triggers the off-route alert. */
  offRouteM: 30 | 50 | 100;
  /** Following starts by itself within this distance (m) of the track. */
  startRadiusM: 50 | 100 | 200;
  /** Warn when the estimated arrival is after sunset. */
  sunsetAlert: boolean;
  /** Ask "is everything OK?" after 10 minutes without moving. */
  stillAlert: boolean;
  /** Rotate the map to the walking direction while moving. */
  rotateMap: boolean;
  /** Record your own track while following, for the end-of-route comparison. */
  recordWhileFollowing: boolean;
  /** Walking pace used for time estimates. */
  pace: "relaxed" | "normal" | "fast";
  /** Announce points of interest when approaching them. */
  poiAlerts: boolean;
  /** Base layer for maps: standard, terrain (relief) or satellite. */
  mapLayer: MapLayer;
  /** Who you usually go with: people (you included) and dogs. */
  people: number;
  /** Number of dogs: always dogsInfo.length (kept for older code). */
  dogs: number;
  /** Each dog's details (Settings → Tus perros). */
  dogsInfo: Dog[];
  /** Furthest you usually drive for a day out (minutes each way). */
  maxDriveMin: MaxDrive;
  /** App that opens "how to get there": Google Maps, Waze, or the phone's chooser. */
  navApp: NavApp;
}

export type MaxDrive = 60 | 90 | 120 | 180;
export type NavApp = "google" | "waze" | "ask";

const DEFAULTS: Prefs = {
  language: "auto",
  units: "metric",
  theme: "auto",
  voice: false,
  offRouteM: 50,
  startRadiusM: 100,
  sunsetAlert: true,
  stillAlert: true,
  rotateMap: true,
  recordWhileFollowing: true,
  pace: "normal",
  poiAlerts: true,
  mapLayer: "standard",
  people: 1,
  dogs: 0,
  dogsInfo: [],
  maxDriveMin: 120,
  navApp: "google",
};
const FILE_NAME = "rumio-prefs.json";
const prefsFile = () => new File(Paths.document, FILE_NAME);

let current: Prefs = { ...DEFAULTS };

export function getPrefs(): Prefs {
  return current;
}

function apply(p: Prefs): void {
  setLanguage(p.language === "auto" ? detectLanguage() : p.language);
  setUnits(p.units);
  setPaceValue(p.pace);
  applyThemePref(p.theme);
  setMapLayerValue(p.mapLayer);
}

function parsePrefs(raw: Partial<Prefs>): Prefs {
  return {
    language: raw.language === "es" || raw.language === "en" ? raw.language : "auto",
    units: raw.units === "imperial" ? "imperial" : "metric",
    theme: raw.theme === "light" || raw.theme === "dark" ? raw.theme : "auto",
    voice: raw.voice === true,
    offRouteM: raw.offRouteM === 30 || raw.offRouteM === 100 ? raw.offRouteM : 50,
    startRadiusM: raw.startRadiusM === 50 || raw.startRadiusM === 200 ? raw.startRadiusM : 100,
    sunsetAlert: raw.sunsetAlert !== false,
    stillAlert: raw.stillAlert !== false,
    rotateMap: raw.rotateMap !== false,
    recordWhileFollowing: raw.recordWhileFollowing !== false,
    pace: raw.pace === "relaxed" || raw.pace === "fast" ? raw.pace : "normal",
    poiAlerts: raw.poiAlerts !== false,
    mapLayer: parseMapLayer(raw.mapLayer),
    people: clampInt(raw.people, 1, 10, 1),
    maxDriveMin: ([60, 90, 180] as const).find((v) => v === raw.maxDriveMin) ?? 120,
    navApp: raw.navApp === "waze" || raw.navApp === "ask" ? raw.navApp : "google",
    ...dogsOf(raw),
  };
}

/** Dog details win; an older saved count becomes that many unnamed dogs. */
function dogsOf(raw: Partial<Prefs>): { dogs: number; dogsInfo: Dog[] } {
  let info = parseDogs(raw.dogsInfo);
  if (!info.length) {
    const n = clampInt(raw.dogs, 0, 6, 0);
    info = Array.from({ length: n }, (_, i) => newDog(i));
  }
  return { dogs: info.length, dogsInfo: info };
}

function clampInt(v: unknown, min: number, max: number, def: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def;
}

// Language and units are applied synchronously when this module loads — i.e.
// before the first screen renders — so a chosen language shows everywhere from
// the start instead of the phone's language flashing first.
try {
  const f = prefsFile();
  if (f.exists) {
    current = parsePrefs(JSON.parse(f.textSync()) as Partial<Prefs>);
    setLanguage(current.language === "auto" ? detectLanguage() : current.language);
    setUnits(current.units);
    setPaceValue(current.pace);
    setMapLayerValue(current.mapLayer);
  }
} catch {
  // Defaults; loadPrefs() below retries.
}

/** Read the saved preferences and apply them. Call once at app start. */
export async function loadPrefs(): Promise<Prefs> {
  try {
    const f = prefsFile();
    if (f.exists) current = parsePrefs(JSON.parse(await f.text()) as Partial<Prefs>);
  } catch {
    current = { ...DEFAULTS };
  }
  apply(current);
  return current;
}

/** Merge, apply and persist a change. */
export function updatePrefs(patch: Partial<Prefs>): Prefs {
  current = { ...current, ...patch };
  if (patch.dogsInfo) current.dogs = patch.dogsInfo.length;
  else if (patch.dogs != null && patch.dogs !== current.dogsInfo.length) {
    const n = clampInt(patch.dogs, 0, 6, 0);
    current.dogsInfo = Array.from({ length: n }, (_, i) => current.dogsInfo[i] ?? newDog(i));
    current.dogs = n;
  }
  apply(current);
  try {
    const f = prefsFile();
    f.create({ overwrite: true });
    f.write(JSON.stringify(current));
  } catch {
    // Persistence is best-effort; the choice still applies for this session.
  }
  return current;
}
