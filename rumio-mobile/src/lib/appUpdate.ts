import { File, Paths } from "expo-file-system";
import { useEffect, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";

/**
 * "There's a new version": the APK is installed by hand, so nobody finds out on
 * their own. Each build carries its number and leaves it next to the APK
 * (build.json in the same release); a higher one there means there's an update.
 */
const RELEASE = "https://github.com/SirAllap/rumio/releases/download/preview-apk";
export const APK_URL = `${RELEASE}/rumio-preview.apk`;
export const BUILD = Number(process.env.EXPO_PUBLIC_BUILD ?? 0) || 0;

const EVERY = 6 * 3_600_000;

interface Saved {
  at: number;
  latest: number;
  /** "Later" was tapped for this build: not again until the next one. */
  dismissed: number;
}

const file = () => new File(Paths.document, "app-update.json");
const listeners = new Set<() => void>();
let memo: Saved | null = null;

function state(): Saved {
  if (memo) return memo;
  memo = { at: 0, latest: 0, dismissed: 0 };
  try {
    const f = file();
    if (f.exists) memo = { ...memo, ...(JSON.parse(f.textSync() || "{}") as Partial<Saved>) };
  } catch {
    /* start again */
  }
  return memo;
}

function save(patch: Partial<Saved>) {
  memo = { ...state(), ...patch };
  try {
    const f = file();
    f.create({ overwrite: true });
    f.write(JSON.stringify(memo));
  } catch {
    /* best-effort */
  }
  listeners.forEach((l) => l());
}

/** The build to offer, or 0. Builds without a number (development) never ask. */
export const updateFor = (installed: number, s: Pick<Saved, "latest" | "dismissed">): number =>
  installed > 0 && s.latest > installed && s.latest > s.dismissed ? s.latest : 0;

export async function checkForUpdate(now = Date.now()): Promise<void> {
  if (!BUILD || Platform.OS !== "android" || now - state().at < EVERY) return;
  try {
    const r = await fetch(`${RELEASE}/build.json?t=${now}`);
    if (!r.ok) return;
    const latest = Number(((await r.json()) as { build?: number }).build);
    if (latest > 0) save({ at: now, latest });
  } catch {
    // No signal: next time.
  }
}

export const dismissUpdate = () => save({ dismissed: state().latest });

/** The newer build's number while there is one to offer, 0 otherwise. */
export function useAppUpdate(): number {
  useEffect(() => {
    void checkForUpdate();
    const sub = AppState.addEventListener("change", (s) => s === "active" && void checkForUpdate());
    return () => sub.remove();
  }, []);
  const get = () => updateFor(BUILD, state());
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    get,
    get,
  );
}
