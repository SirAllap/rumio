import * as SecureStore from "expo-secure-store";
import { Appearance, StyleSheet } from "react-native";

import { darkStyle } from "./darkColors";
import { darkFlag, setDark } from "./darkFlag";

/**
 * Dark mode runtime. Imported first from the app entry (/index.js), before any
 * screen builds its styles.
 *
 * StyleSheet.create is wrapped so every style is exposed as a getter that
 * returns its light or dark version depending on `darkFlag.dark` AT RENDER TIME.
 * The dark version is derived from the light one (darkColors.ts) the first time
 * it is needed. That is what lets the theme change live: flipping the flag and
 * re-rendering is enough, no restart.
 */

export type ThemePref = "auto" | "light" | "dark";

const KEY = "rumio.theme";

let pref: ThemePref = "auto";

function readStoredPref(): ThemePref {
  try {
    const v = SecureStore.getItem(KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

function systemIsDark(): boolean {
  try {
    return Appearance.getColorScheme() === "dark";
  } catch {
    return false;
  }
}

/** Apply a theme preference now (live) and remember it for the next start. */
export function applyThemePref(next: ThemePref): void {
  pref = next;
  try {
    // Native chrome (alerts, keyboard, pickers) follows the choice too.
    Appearance.setColorScheme(next === "auto" ? "unspecified" : next);
  } catch {
    // Not supported on this runtime: only the app's own colours change.
  }
  setDark(next === "dark" || (next === "auto" && systemIsDark()));
  try {
    SecureStore.setItem(KEY, next);
  } catch {
    // Best-effort: without storage the choice just doesn't persist.
  }
}

export function getThemePref(): ThemePref {
  return pref;
}

/** What the app thinks, for the Settings diagnostic line. */
export function themeDiagnostics(): { pref: ThemePref; system: string; dark: boolean } {
  let system = "?";
  try {
    system = String(Appearance.getColorScheme() ?? "null");
  } catch {
    system = "error";
  }
  return { pref, system, dark: darkFlag.dark };
}

// ---- Startup -------------------------------------------------------------

pref = readStoredPref();
// Read the system scheme BEFORE touching it, then follow the stored choice.
setDark(pref === "dark" || (pref === "auto" && systemIsDark()));

// Follow the phone's theme while the preference is "auto".
try {
  Appearance.addChangeListener(({ colorScheme }) => {
    if (pref === "auto") setDark(colorScheme === "dark");
  });
} catch {
  // No change events on this runtime.
}

const original = StyleSheet.create.bind(StyleSheet);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(StyleSheet as any).create = (styles: any) => {
  const light = original(styles);
  let dark: typeof light | null = null;
  const out = {} as typeof light;
  for (const key of Object.keys(light)) {
    Object.defineProperty(out, key, {
      enumerable: true,
      get: () => {
        if (!darkFlag.dark) return light[key as keyof typeof light];
        if (!dark) dark = original(darkStyle(styles));
        return dark[key as keyof typeof dark];
      },
    });
  }
  return out;
};
