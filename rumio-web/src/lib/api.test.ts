// Tests for the security-critical auth path in lib/api.ts (#148):
//   - a 401 triggers exactly one refresh and one retry
//   - N concurrent 401s share a single refresh call
//   - a rotated `refresh` token from the response is persisted
//   - a failed refresh clears tokens and does not loop
//
// `refreshing` is module-level singleton state, so we reset modules and
// re-import per test to get a clean in-flight-refresh state.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ACCESS_KEY = "rumio_access";
const REFRESH_KEY = "rumio_refresh";

// Minimal in-memory localStorage for the node test environment.
class MemoryStorage {
  private store = new Map<string, string>();
  getItem(k: string) {
    return this.store.has(k) ? this.store.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.store.set(k, String(v));
  }
  removeItem(k: string) {
    this.store.delete(k);
  }
  clear() {
    this.store.clear();
  }
  get length() {
    return this.store.size;
  }
  key(i: number) {
    return Array.from(this.store.keys())[i] ?? null;
  }
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function loadApi() {
  vi.resetModules();
  return import("./api");
}

beforeEach(() => {
  const storage = new MemoryStorage();
  // jsdom isn't used (node env); stub window + localStorage so the client-only
  // code paths run.
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", { localStorage: storage, addEventListener() {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("apiFetch refresh-and-retry", () => {
  it("refreshes once and retries once on a 401", async () => {
    localStorage.setItem(ACCESS_KEY, "old-access");
    localStorage.setItem(REFRESH_KEY, "refresh-1");

    const api = await loadApi();

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/auth/refresh/")) {
          return jsonResponse(200, { access: "new-access" });
        }
        // Protected endpoint: 401 with the old token, 200 with the new one.
        const auth = new Headers(init?.headers).get("Authorization");
        if (auth === "Bearer new-access") return jsonResponse(200, { ok: true });
        return jsonResponse(401, { detail: "expired" });
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await api.apiFetch<{ ok: boolean }>("/api/protected/", {
      auth: true,
    });
    expect(result).toEqual({ ok: true });

    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    const refreshCalls = calls.filter((u) => u.endsWith("/api/auth/refresh/"));
    const protectedCalls = calls.filter((u) => u.endsWith("/api/protected/"));
    expect(refreshCalls).toHaveLength(1); // exactly one refresh
    expect(protectedCalls).toHaveLength(2); // original + one retry
    expect(localStorage.getItem(ACCESS_KEY)).toBe("new-access");
  });

  it("shares a single refresh across N concurrent 401s", async () => {
    localStorage.setItem(ACCESS_KEY, "old-access");
    localStorage.setItem(REFRESH_KEY, "refresh-1");

    const api = await loadApi();

    let refreshCount = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/auth/refresh/")) {
          refreshCount++;
          // Small delay so all callers see the same in-flight promise.
          await new Promise((r) => setTimeout(r, 10));
          return jsonResponse(200, { access: "new-access", refresh: "refresh-2" });
        }
        const auth = new Headers(init?.headers).get("Authorization");
        if (auth === "Bearer new-access") return jsonResponse(200, { ok: true });
        return jsonResponse(401, { detail: "expired" });
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    const results = await Promise.all([
      api.apiFetch("/api/a/", { auth: true }),
      api.apiFetch("/api/b/", { auth: true }),
      api.apiFetch("/api/c/", { auth: true }),
    ]);

    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(refreshCount).toBe(1); // single shared refresh
    // The rotated refresh token is persisted.
    expect(localStorage.getItem(REFRESH_KEY)).toBe("refresh-2");
  });

  it("persists a rotated refresh token from the refresh response", async () => {
    localStorage.setItem(ACCESS_KEY, "old-access");
    localStorage.setItem(REFRESH_KEY, "refresh-1");

    const api = await loadApi();

    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/auth/refresh/")) {
          return jsonResponse(200, {
            access: "new-access",
            refresh: "rotated-refresh",
          });
        }
        const auth = new Headers(init?.headers).get("Authorization");
        if (auth === "Bearer new-access") return jsonResponse(200, { ok: true });
        return jsonResponse(401, {});
      }
    );
    vi.stubGlobal("fetch", fetchMock);

    await api.apiFetch("/api/protected/", { auth: true });
    expect(localStorage.getItem(ACCESS_KEY)).toBe("new-access");
    expect(localStorage.getItem(REFRESH_KEY)).toBe("rotated-refresh");
  });

  it("clears tokens and does not loop when refresh fails", async () => {
    localStorage.setItem(ACCESS_KEY, "old-access");
    localStorage.setItem(REFRESH_KEY, "refresh-1");

    const api = await loadApi();

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/auth/refresh/")) {
        return jsonResponse(401, { detail: "invalid refresh" });
      }
      return jsonResponse(401, { detail: "expired" });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      api.apiFetch("/api/protected/", { auth: true })
    ).rejects.toMatchObject({ status: 401 });

    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    const refreshCalls = calls.filter((u) => u.endsWith("/api/auth/refresh/"));
    const protectedCalls = calls.filter((u) => u.endsWith("/api/protected/"));
    expect(refreshCalls).toHaveLength(1); // one refresh attempt
    expect(protectedCalls).toHaveLength(1); // no retry — failed refresh, no loop
    // Tokens were cleared by the failed refresh.
    expect(localStorage.getItem(ACCESS_KEY)).toBeNull();
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull();
  });
});
