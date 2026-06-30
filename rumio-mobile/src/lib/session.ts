import { File, Paths } from "expo-file-system";

import type { User } from "./types";

/**
 * Cached copy of the signed-in user, so the app can show you as logged in (with
 * your profile) when it launches OFFLINE. Tokens already survive restarts in
 * SecureStore, but the user object used to require a network call to /me — so an
 * offline launch looked logged-out and blocked every authed screen. We persist
 * the last /me response here and restore it when the network is unreachable.
 *
 * Document dir (not cache) so the OS won't reclaim it; cleared on real logout
 * or a 401/403 (genuine session end). Profile fields only — no secrets.
 */

const sessionFile = () => new File(Paths.document, "session-user.json");

export async function cacheUser(user: User): Promise<void> {
  try {
    const f = sessionFile();
    f.create({ overwrite: true });
    f.write(JSON.stringify(user));
  } catch {
    /* best-effort — a failed write just means no offline profile */
  }
}

export async function getCachedUser(): Promise<User | null> {
  try {
    const f = sessionFile();
    if (!f.exists) return null;
    const txt = await f.text();
    return txt ? (JSON.parse(txt) as User) : null;
  } catch {
    return null;
  }
}

export async function clearCachedUser(): Promise<void> {
  try {
    const f = sessionFile();
    if (f.exists) f.delete();
  } catch {
    /* ignore */
  }
}
