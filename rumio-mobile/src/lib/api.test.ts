import { beforeEach, describe, expect, it, vi } from "vitest";

// `__DEV__` is provided to modules under test via vitest.config.ts `define`, so
// config.ts takes its dev path (no https/url requirement) at import time.

// expo-file-system is a native module vitest can't load; stub File (used for
// multipart photo uploads) so importing ./api works under test.
vi.mock("expo-file-system", () => ({
  File: class {
    constructor(..._uris: unknown[]) {}
  },
}));

// In-memory SecureStore so we can assert on what gets persisted/cleared.
const store = new Map<string, string>();
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async (k: string) => store.get(k) ?? null),
  setItemAsync: vi.fn(async (k: string, v: string) => {
    store.set(k, v);
  }),
  deleteItemAsync: vi.fn(async (k: string) => {
    store.delete(k);
  }),
}));

import {
  ApiError,
  apiFetch,
  clearTokens,
  loadTokens,
  setTokens,
} from "./api";
import { isOffline, setOffline } from "./connectivity";

const ACCESS_KEY = "rumio_access";
const REFRESH_KEY = "rumio_refresh";

type MockResponse = {
  status: number;
  body?: unknown;
};

/** Build a minimal Response-like object for the fetch mock. */
function makeResponse({ status, body }: MockResponse): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (body == null ? "" : JSON.stringify(body)),
  } as unknown as Response;
}

const fetchMock = vi.fn();

beforeEach(async () => {
  store.clear();
  setOffline(false);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  // Seed valid tokens for the authenticated paths.
  await setTokens({ access: "access-1", refresh: "refresh-1" });
});

describe("apiFetch token refresh / retry-on-401", () => {
  it("refreshes once and retries the original request on a 401", async () => {
    fetchMock
      // 1. initial request -> 401
      .mockResolvedValueOnce(makeResponse({ status: 401 }))
      // 2. refresh -> new tokens
      .mockResolvedValueOnce(
        makeResponse({ status: 200, body: { access: "access-2" } }),
      )
      // 3. retry -> success
      .mockResolvedValueOnce(makeResponse({ status: 200, body: { ok: true } }));

    const result = await apiFetch<{ ok: boolean }>("/api/thing/", {
      auth: true,
    });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    // Refresh hit the refresh endpoint.
    expect(fetchMock.mock.calls[1][0]).toContain("/api/auth/refresh/");
    // The retry carried the refreshed access token.
    const retryInit = fetchMock.mock.calls[2][1] as RequestInit;
    expect((retryInit.headers as Record<string, string>).Authorization).toBe(
      "Bearer access-2",
    );
  });

  it("persists a rotated refresh token to SecureStore", async () => {
    const SecureStore = await import("expo-secure-store");
    fetchMock
      .mockResolvedValueOnce(makeResponse({ status: 401 }))
      .mockResolvedValueOnce(
        makeResponse({
          status: 200,
          body: { access: "access-2", refresh: "refresh-2" },
        }),
      )
      .mockResolvedValueOnce(makeResponse({ status: 200, body: {} }));

    await apiFetch("/api/thing/", { auth: true });

    expect(store.get(ACCESS_KEY)).toBe("access-2");
    expect(store.get(REFRESH_KEY)).toBe("refresh-2");
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      REFRESH_KEY,
      "refresh-2",
    );
  });

  it("dedupes concurrent 401s into a single refresh (single-flight)", async () => {
    let refreshCalls = 0;
    fetchMock.mockImplementation(
      async (_url: string, init?: RequestInit) => {
        const url = String(_url);
        if (url.includes("/api/auth/refresh/")) {
          refreshCalls += 1;
          return makeResponse({ status: 200, body: { access: "access-2" } });
        }
        // Requests carrying the original token 401; the refreshed token wins.
        const auth = (init?.headers as Record<string, string> | undefined)
          ?.Authorization;
        return auth === "Bearer access-2"
          ? makeResponse({ status: 200, body: { ok: true } })
          : makeResponse({ status: 401 });
      },
    );

    await Promise.all([
      apiFetch("/api/a/", { auth: true }),
      apiFetch("/api/b/", { auth: true }),
      apiFetch("/api/c/", { auth: true }),
    ]);

    // Despite three concurrent 401s, only one refresh should have run.
    expect(refreshCalls).toBe(1);
  });

  it("clears tokens when the refresh itself fails (invalid refresh token)", async () => {
    fetchMock
      .mockResolvedValueOnce(makeResponse({ status: 401 }))
      // refresh rejected by the server
      .mockResolvedValueOnce(makeResponse({ status: 401 }));

    await expect(apiFetch("/api/thing/", { auth: true })).rejects.toBeInstanceOf(
      ApiError,
    );

    expect(store.get(ACCESS_KEY)).toBeUndefined();
    expect(store.get(REFRESH_KEY)).toBeUndefined();
  });

  it("keeps the session when the refresh hits a server error (API waking up)", async () => {
    fetchMock
      .mockResolvedValueOnce(makeResponse({ status: 401 }))
      // Render cold start / deploy: a 503, not a verdict on the token
      .mockResolvedValueOnce(makeResponse({ status: 503 }));

    await expect(apiFetch("/api/thing/", { auth: true })).rejects.toBeInstanceOf(
      ApiError,
    );

    expect(store.get(ACCESS_KEY)).toBe("access-1");
    expect(store.get(REFRESH_KEY)).toBe("refresh-1");
  });

  it("does not attempt a refresh for unauthenticated requests", async () => {
    fetchMock.mockResolvedValueOnce(makeResponse({ status: 401 }));

    await expect(apiFetch("/api/public/")).rejects.toBeInstanceOf(ApiError);
    // Only the single request — no refresh, no retry.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rebuilds a FormData body per attempt via bodyFactory on retry", async () => {
    const created: FormData[] = [];
    const bodyFactory = () => {
      const f = new FormData();
      created.push(f);
      return f;
    };
    fetchMock
      .mockResolvedValueOnce(makeResponse({ status: 401 }))
      .mockResolvedValueOnce(
        makeResponse({ status: 200, body: { access: "access-2" } }),
      )
      .mockResolvedValueOnce(makeResponse({ status: 200, body: { ok: true } }));

    await apiFetch("/api/upload/", {
      method: "POST",
      bodyFactory,
      auth: true,
    });

    // Factory invoked once for the initial attempt and once for the retry.
    expect(created.length).toBe(2);
    expect(created[0]).not.toBe(created[1]);
  });

  it("does NOT attach an abort signal to multipart uploads", async () => {
    // RN's Android networking fails a file upload outright when a signal is
    // attached, so uploads must be sent without one. Regression guard for the
    // bug where every file upload failed with "Couldn't reach the server".
    fetchMock.mockResolvedValueOnce(makeResponse({ status: 201, body: { id: 1 } }));

    await apiFetch("/api/upload/", {
      method: "POST",
      bodyFactory: () => new FormData(),
      auth: true,
    });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.signal).toBeUndefined();
  });

  it("attaches an abort signal to non-upload requests (for timeout)", async () => {
    fetchMock.mockResolvedValueOnce(makeResponse({ status: 200, body: {} }));

    await apiFetch("/api/thing/", { auth: true });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.signal).toBeDefined();
  });

  it("loadTokens reads persisted tokens from SecureStore", async () => {
    store.set(ACCESS_KEY, "persisted-access");
    store.set(REFRESH_KEY, "persisted-refresh");
    await loadTokens();
    // A subsequent authed request should attach the persisted access token.
    fetchMock.mockResolvedValueOnce(makeResponse({ status: 200, body: {} }));
    await apiFetch("/api/thing/", { auth: true });
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer persisted-access",
    );
    await clearTokens();
  });
});

describe("GET cache", () => {
  it("remembers a GET answer and peek() returns it without a request", async () => {
    const { getSaved, peek } = await import("./api");
    fetchMock.mockResolvedValueOnce(makeResponse({ status: 200, body: { count: 1, next: null, previous: null, results: [{ id: 7 }] } }));
    await getSaved(1);
    const calls = fetchMock.mock.calls.length;
    expect(peek(() => getSaved(1))?.results[0]).toEqual({ id: 7 });
    expect(fetchMock.mock.calls.length).toBe(calls); // peek never hits the network
    expect(peek(() => getSaved(2))).toBeUndefined();
  });

  it("falls back to the last answer when the network fails", async () => {
    const { getFeed } = await import("./api");
    fetchMock.mockResolvedValueOnce(makeResponse({ status: 200, body: { count: 1, next: null, previous: null, results: [{ id: 3 }] } }));
    await getFeed(1);
    fetchMock.mockRejectedValueOnce(new TypeError("Network request failed"));
    const again = await getFeed(1);
    expect(again.results[0]).toEqual({ id: 3 });
  });

  it("still throws on network failure when nothing is cached", async () => {
    const { getFeed } = await import("./api");
    fetchMock.mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(getFeed(99)).rejects.toThrow();
  });

  it("never caches writes", async () => {
    const { peek } = await import("./api");
    fetchMock.mockResolvedValueOnce(makeResponse({ status: 201, body: { ok: true } }));
    await apiFetch("/api/x/", { method: "POST", body: { a: 1 } });
    expect(peek(() => apiFetch("/api/x/"))).toBeUndefined();
  });

  it("while offline, answers from the phone at once and refreshes quietly", async () => {
    const { getFeed } = await import("./api");
    fetchMock.mockResolvedValueOnce(makeResponse({ status: 200, body: { count: 1, next: null, previous: null, results: [{ id: 5 }] } }));
    await getFeed(5);
    setOffline(true);
    // The background refresh never settles: the answer must not wait for it.
    let release: (r: Response) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (release = r)));
    const t0 = Date.now();
    const page = await getFeed(5);
    expect(Date.now() - t0).toBeLessThan(200);
    expect(page.results[0]).toEqual({ id: 5 });
    expect(isOffline()).toBe(true);
    // Signal comes back: the quiet refresh flips us online.
    release(makeResponse({ status: 200, body: { count: 1, next: null, previous: null, results: [{ id: 6 }] } }));
    await vi.waitFor(() => expect(isOffline()).toBe(false));
  });

  it("a hard network failure marks the app offline", async () => {
    const { getFeed } = await import("./api");
    fetchMock.mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(getFeed(77)).rejects.toThrow();
    expect(isOffline()).toBe(true);
  });
});
