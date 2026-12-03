import { beforeEach, describe, expect, it, vi } from "vitest";

// A fake disk that survives "restarting the app" (re-importing the module).
const disk = new Map<string, string>();
vi.mock("expo-file-system", () => ({
  Paths: { document: { uri: "file:///doc" } },
  File: class {
    uri: string;
    constructor(dir: { uri: string }, name: string) {
      this.uri = `${dir.uri}/${name}`;
    }
    get exists() {
      return disk.has(this.uri);
    }
    create() {
      disk.set(this.uri, disk.get(this.uri) ?? "");
    }
    write(s: string) {
      disk.set(this.uri, s);
    }
    async text() {
      return disk.get(this.uri) ?? "";
    }
    delete() {
      disk.delete(this.uri);
    }
  },
}));

async function freshApp() {
  vi.resetModules();
  return import("./apiCache");
}

beforeEach(() => disk.clear());

describe("apiCache on disk", () => {
  it("survives closing and reopening the app", async () => {
    const a = await freshApp();
    await a.loadApiCache();
    a.writeCache("/api/users/x/routes/?page=1", { results: [{ id: 1 }] });
    a.flushApiCache(); // app goes to background
    const b = await freshApp();
    expect(b.readCache("/api/users/x/routes/?page=1")).toBeUndefined();
    await b.loadApiCache();
    expect(b.readCache("/api/users/x/routes/?page=1")).toEqual({ results: [{ id: 1 }] });
  });

  it("saves by itself a moment after an answer arrives", async () => {
    vi.useFakeTimers();
    const a = await freshApp();
    a.writeCache("/k", 1);
    vi.advanceTimersByTime(1100);
    vi.useRealTimers();
    const b = await freshApp();
    await b.loadApiCache();
    expect(b.readCache("/k")).toBe(1);
  });

  it("skips huge answers and is wiped on logout", async () => {
    const a = await freshApp();
    a.writeCache("/big", "x".repeat(500_000));
    expect(a.hasCache("/big")).toBe(false);
    a.writeCache("/k", 1);
    a.flushApiCache();
    a.clearApiCache();
    const b = await freshApp();
    await b.loadApiCache();
    expect(b.hasCache("/k")).toBe(false);
  });
});
