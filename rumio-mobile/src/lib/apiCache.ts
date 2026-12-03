import { File, Paths } from "expo-file-system";

/**
 * Last good answer of every GET, kept on the phone. Screens draw from it at
 * once (no spinner for things you've already seen) and refresh behind; with
 * no signal, or while the free server wakes, the API falls back to it.
 *
 * One JSON file in the documents dir (the OS won't purge it), loaded into
 * memory at launch, rewritten at most once a second. Capped so it can't grow
 * forever; cleared on logout.
 */

const MAX_ENTRIES = 300;
const mem = new Map<string, unknown>();
let loaded = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

const file = () => new File(Paths.document, "api-cache.json");

export async function loadApiCache(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const f = file();
    if (!f.exists) return;
    const data = JSON.parse(await f.text()) as [string, unknown][];
    for (const [k, v] of data) if (!mem.has(k)) mem.set(k, v);
  } catch {
    /* corrupt or unreadable: start empty */
  }
}

/** Write the cache to disk now (also called when the app goes to background). */
export function flushApiCache(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!dirty) return;
  dirty = false;
  try {
    const f = file();
    f.create({ overwrite: true });
    f.write(JSON.stringify([...mem.entries()]));
  } catch {
    /* best-effort */
  }
}

let dirty = false;
function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(flushApiCache, 1000);
}

/** Answers bigger than this aren't kept (a huge one would slow every launch). */
const MAX_VALUE_CHARS = 400_000;

export function readCache<T>(key: string): T | undefined {
  return mem.get(key) as T | undefined;
}

export function hasCache(key: string): boolean {
  return mem.has(key);
}

export function writeCache(key: string, value: unknown): void {
  if (value === undefined) return;
  try {
    if (JSON.stringify(value).length > MAX_VALUE_CHARS) return;
  } catch {
    return;
  }
  mem.delete(key); // re-insert = most recent
  mem.set(key, value);
  while (mem.size > MAX_ENTRIES) mem.delete(mem.keys().next().value as string);
  scheduleSave();
}

export function clearApiCache(): void {
  mem.clear();
  dirty = false;
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    const f = file();
    if (f.exists) f.delete();
  } catch {
    /* ignore */
  }
}
