import { useSyncExternalStore } from "react";

/**
 * Whether dark mode is active, as a tiny observable store (dependency-free so
 * pure code and tests can use it). darkMode.ts decides the value; components
 * subscribe through `useDark()` so a change re-renders them immediately.
 */
export const darkFlag = {
  dark: false,
  /**
   * False while modules are still being loaded. Semantic `colors` read at module
   * load (inside StyleSheet.create) must stay the LIGHT originals, because the
   * StyleSheet layer derives the dark variant from them; they only turn dark
   * once the app is up and rendering.
   */
  ready: false,
};

const listeners = new Set<() => void>();

export function setDark(value: boolean): void {
  if (darkFlag.dark === value) return;
  darkFlag.dark = value;
  listeners.forEach((l) => l());
}

export function subscribeDark(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** True when dark mode is on; re-renders the caller when it changes. */
export function useDark(): boolean {
  return useSyncExternalStore(
    subscribeDark,
    () => darkFlag.dark,
    () => darkFlag.dark,
  );
}
