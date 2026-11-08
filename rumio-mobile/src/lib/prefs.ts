import { File, Paths } from "expo-file-system";

import { applyThemePref, type ThemePref } from "./darkMode";
import { detectLanguage, setLanguage, type Lang } from "./i18n";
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
}

const DEFAULTS: Prefs = { language: "auto", units: "metric", theme: "auto", voice: false };
const FILE_NAME = "rumio-prefs.json";
const prefsFile = () => new File(Paths.document, FILE_NAME);

let current: Prefs = { ...DEFAULTS };

export function getPrefs(): Prefs {
  return current;
}

function apply(p: Prefs): void {
  setLanguage(p.language === "auto" ? detectLanguage() : p.language);
  setUnits(p.units);
  applyThemePref(p.theme);
}

/** Read the saved preferences and apply them. Call once at app start. */
export async function loadPrefs(): Promise<Prefs> {
  try {
    const f = prefsFile();
    if (f.exists) {
      const raw = JSON.parse(await f.text()) as Partial<Prefs>;
      current = {
        language: raw.language === "es" || raw.language === "en" ? raw.language : "auto",
        units: raw.units === "imperial" ? "imperial" : "metric",
        theme: raw.theme === "light" || raw.theme === "dark" ? raw.theme : "auto",
        voice: raw.voice === true,
      };
    }
  } catch {
    current = { ...DEFAULTS };
  }
  apply(current);
  return current;
}

/** Merge, apply and persist a change. */
export function updatePrefs(patch: Partial<Prefs>): Prefs {
  current = { ...current, ...patch };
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
