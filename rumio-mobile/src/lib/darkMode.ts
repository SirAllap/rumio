import * as SecureStore from "expo-secure-store";
import { Appearance, StyleSheet } from "react-native";

import { darkStyle } from "./darkColors";
import { darkFlag } from "./darkFlag";

/**
 * Dark mode, decided ONCE at startup.
 *
 * This module is imported first from the app entry (see /index.js), before any
 * screen builds its styles. When dark mode is on, StyleSheet.create is wrapped so
 * every colour written into a stylesheet is remapped to its dark equivalent
 * (see darkColors.ts). Because styles are created at import time, a change of
 * theme applies the next time the app starts.
 */

export type ThemePref = "auto" | "light" | "dark";

const KEY = "rumio.theme";

function readPref(): ThemePref {
  try {
    const v = SecureStore.getItem(KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

const pref: ThemePref = readPref();

// Make native pieces (alerts, keyboard, pickers) follow the chosen theme too.
try {
  Appearance.setColorScheme(pref === "auto" ? "unspecified" : pref);
} catch {
  // Older runtimes: native chrome just follows the system.
}

export const isDark: boolean =
  pref === "dark" || (pref === "auto" && Appearance.getColorScheme() === "dark");
darkFlag.dark = isDark;

export function getThemePref(): ThemePref {
  return pref;
}

/** Persist the choice. It is applied on the next app start. */
export function setThemePref(next: ThemePref): void {
  try {
    SecureStore.setItem(KEY, next);
  } catch {
    // Best-effort: without storage the choice simply doesn't persist.
  }
}

if (isDark) {
  const original = StyleSheet.create.bind(StyleSheet);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (StyleSheet as any).create = (styles: any) => original(darkStyle(styles));
}
