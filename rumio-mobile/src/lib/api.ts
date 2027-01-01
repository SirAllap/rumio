import { File } from "expo-file-system";
import { hasCache, readCache, writeCache } from "./apiCache";
import { isOffline, setOffline } from "./connectivity";
import { tx } from "./i18n";
import { trackRequest } from "./netActivity";
import * as SecureStore from "expo-secure-store";

import { API_URL } from "./config";
import { dogQuery } from "./dogFilters";
import type {
  DogReport,
  DogReportKind,
  AuthTokens,
  Challenge,
  Collection,
  CollectionDetail,
  Comment,
  Completion,
  CompletionPhoto,
  ConditionReport,
  HeatPoint,
  Notification,
  Paginated,
  Review,
  RouteDetail,
  RouteFilters,
  ReportReason,
  ReportTargetType,
  RouteListItem,
  RoutePhoto,
  TrackingSession,
  User,
  UserBadges,
  UserStats,
  Waypoint,
} from "./types";

const ACCESS_KEY = "rumio_access";
const REFRESH_KEY = "rumio_refresh";

// In-memory token cache so request building stays synchronous; persisted to
// the device keychain/keystore (encrypted) so the session survives restarts.
let accessToken: string | null = null;
let refreshToken: string | null = null;

export async function loadTokens(): Promise<void> {
  // Best-effort: a SecureStore read failure must not reject and hang app startup.
  try {
    accessToken = await SecureStore.getItemAsync(ACCESS_KEY);
    refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  } catch {
    accessToken = null;
    refreshToken = null;
  }
}

/** True when a refresh token is loaded — i.e. there's a (possibly offline) session. */
export function hasSession(): boolean {
  return !!refreshToken;
}

export async function setTokens(tokens: AuthTokens): Promise<void> {
  accessToken = tokens.access;
  refreshToken = tokens.refresh;
  await SecureStore.setItemAsync(ACCESS_KEY, tokens.access);
  await SecureStore.setItemAsync(REFRESH_KEY, tokens.refresh);
}

export async function clearTokens(): Promise<void> {
  accessToken = null;
  refreshToken = null;
  await SecureStore.deleteItemAsync(ACCESS_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(status: number, data: unknown) {
    super(`API error ${status}`);
    this.status = status;
    this.data = data;
  }
}

// Raised when a request never reaches the server (offline, DNS, TLS) or is
// aborted by our own timeout. Distinct from ApiError so callers can keep a
// session alive on transient connectivity issues instead of logging out.
export class NetworkError extends Error {
  /** True when the failure was our timeout rather than a hard network error. */
  timeout: boolean;
  constructor(message: string, timeout = false) {
    super(message);
    this.name = "NetworkError";
    this.timeout = timeout;
  }
}

// Default per-request timeouts (ms). Uploads stream large files over flaky
// trailhead connections, so they get a much longer bound than plain requests.
// The free server can take up to a minute to wake from sleep: give it that,
// and let the global "waking up" bar (netActivity) tell the user meanwhile —
// a short timeout made the first tap fail while the server *did* process it,
// so the retry tap created a duplicate.
const DEFAULT_TIMEOUT_MS = 75_000;
const UPLOAD_TIMEOUT_MS = 120_000;

/** Flatten a DRF error response into a readable sentence for the user. */
export function errorMessage(
  err: unknown,
  fallback = tx("Something went wrong. Please try again.", "Algo ha fallado. Inténtalo de nuevo."),
): string {
  // No signal, or the free server took too long to wake: say so plainly rather
  // than a vague "couldn't save", so the user knows a retry will likely work.
  if (err instanceof NetworkError) {
    return err.timeout
      ? tx(
          "The server is taking too long to answer. Try again in a moment.",
          "El servidor está tardando demasiado. Vuelve a intentarlo en un momento.",
        )
      : tx(
          "No connection. Check your signal and try again.",
          "Sin conexión. Revisa la cobertura y vuelve a intentarlo.",
        );
  }
  if (err instanceof ApiError && err.data && typeof err.data === "object") {
    const values = Object.values(err.data as Record<string, unknown>).flat();
    const msg = values.map(String).filter(Boolean).join(" ");
    if (msg) return msg;
  }
  return fallback;
}

interface FetchOptions {
  method?: string;
  body?: Record<string, unknown> | FormData;
  // For multipart uploads: a factory that produces a FRESH FormData per attempt.
  // A FormData instance's underlying file stream can be consumed by the first
  // fetch, so the 401-retry path must rebuild it rather than reuse it.
  bodyFactory?: () => FormData;
  auth?: boolean;
  // Optional caller-provided signal for cancellation (e.g. effect cleanup).
  signal?: AbortSignal;
  // Override the per-request timeout (ms). Defaults to a longer bound for
  // multipart uploads.
  timeoutMs?: number;
}

function buildRequest(
  options: FetchOptions,
  signal?: AbortSignal,
): RequestInit {
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;

  // Rebuild a FormData body per attempt when a factory is supplied.
  const formBody = options.bodyFactory ? options.bodyFactory() : options.body;

  if (formBody instanceof FormData) {
    body = formBody;
  } else if (formBody) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(formBody);
  }
  if (options.auth && accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }
  // `signal` is left undefined for multipart uploads — attaching one makes RN's
  // Android networking fail the upload outright (see fetchWithTimeout).
  return { method: options.method ?? "GET", headers, body, signal };
}

// Run a fetch with a timeout, honouring an optional external abort signal.
// Translates aborts/network failures into NetworkError so callers can tell
// transient connectivity problems apart from real HTTP errors.
async function fetchWithTimeout(
  url: string,
  options: FetchOptions,
): Promise<Response> {
  const isUpload =
    options.body instanceof FormData || options.bodyFactory != null;
  const timeoutMs =
    options.timeoutMs ?? (isUpload ? UPLOAD_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);

  // React Native's Android networking fails a multipart file upload outright
  // ("Network request failed") the moment an AbortSignal is attached to the
  // request. So uploads send NO signal and enforce the timeout with a
  // non-aborting race: the promise rejects on timeout, but we never abort the
  // underlying request, keeping the native file-upload path intact. (Plain
  // JSON requests are unaffected, which is why only uploads were breaking.)
  if (isUpload) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(new NetworkError(`Request timed out after ${timeoutMs}ms`, true)),
        timeoutMs,
      );
    });
    try {
      return await Promise.race([fetch(url, buildRequest(options)), timeout]);
    } catch (err) {
      if (err instanceof NetworkError) throw err;
      throw new NetworkError(
        err instanceof Error ? err.message : "Network request failed",
      );
    } finally {
      clearTimeout(timer);
    }
  }

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) controller.abort();
    else options.signal.addEventListener("abort", onAbort);
  }
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(url, buildRequest(options, controller.signal));
  } catch (err) {
    if (timedOut) {
      throw new NetworkError(`Request timed out after ${timeoutMs}ms`, true);
    }
    // A caller-initiated abort should propagate as-is so effect cleanups can
    // ignore it; everything else is a network failure.
    if (options.signal?.aborted) throw err;
    throw new NetworkError(
      err instanceof Error ? err.message : "Network request failed",
    );
  } finally {
    clearTimeout(timer);
    if (options.signal) options.signal.removeEventListener("abort", onAbort);
  }
}

// Single in-flight refresh shared by all callers. Without this, concurrent 401s
// each refresh; with refresh-token rotation the first one invalidates the rest,
// logging the user out.
//
// The web client (rumio-web/src/lib/api.ts) shares this single-flight/retry
// pattern but refreshes differently (a BFF call carrying an httpOnly cookie, no
// token in JS). The two are intentionally NOT extracted into a shared package
// (see #158): the transports diverge and the shared core is ~10 lines. If you
// change this behaviour, mirror it in the web client.
let refreshing: Promise<boolean> | null = null;

function tryRefresh(): Promise<boolean> {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function doRefresh(): Promise<boolean> {
  if (!refreshToken) return false;
  let res: Response;
  try {
    res = await fetchWithTimeout(`${API_URL}/api/auth/refresh/`, {
      method: "POST",
      body: { refresh: refreshToken },
    });
  } catch {
    // Network error — keep tokens; let the caller fail and retry later.
    return false;
  }
  if (res.status === 400 || res.status === 401) {
    // The server rejected the refresh token itself (expired, blacklisted,
    // malformed): the session is really over.
    await clearTokens();
    return false;
  }
  if (!res.ok) {
    // Server waking up, deploying, rate-limiting… — not a verdict on the
    // session. Keep the tokens and let the caller retry later.
    return false;
  }
  const data = (await res.json()) as { access: string; refresh?: string };
  accessToken = data.access;
  await SecureStore.setItemAsync(ACCESS_KEY, data.access);
  // Refresh tokens rotate server-side; persist the new one.
  if (data.refresh) {
    refreshToken = data.refresh;
    await SecureStore.setItemAsync(REFRESH_KEY, data.refresh);
  }
  return true;
}

// Identical write requests already on their way (same method, path and JSON
// body). A second tap while the first is pending joins it instead of sending a
// duplicate — a safety net under every button, whatever its own UI does.
const inFlightWrites = new Map<string, Promise<unknown>>();

function writeKey(path: string, options: FetchOptions): string | null {
  const method = (options.method ?? "GET").toUpperCase();
  if (method === "GET" || options.bodyFactory || options.body instanceof FormData) return null;
  return `${method} ${path} ${options.body ? JSON.stringify(options.body) : ""}`;
}

// While offline, how long a request may try before giving up.
const OFFLINE_TRY_MS = 8000;

// Set while peek() runs a getter: apiFetch then only records the path.
let peekPath: string | null | undefined;

/**
 * The saved answer of an API getter, without touching the network:
 * `peek(() => getSaved())`. Lets a screen draw instantly from what it showed
 * last time and refresh behind it. Undefined when nothing is cached.
 */
export function peek<T>(call: () => Promise<T>): T | undefined {
  peekPath = null;
  try {
    void call().catch(() => undefined);
    return peekPath ? readCache<T>(peekPath) : undefined;
  } finally {
    peekPath = undefined;
  }
}

const isGet = (options: FetchOptions) => (options.method ?? "GET").toUpperCase() === "GET";

export function apiFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  if (peekPath !== undefined) {
    peekPath = path;
    return Promise.resolve(undefined as T);
  }
  // No internet: don't make anyone wait for a timeout. Answer from the phone
  // (or fail at once, so the screen can say so) — the probe in
  // connectivity.ts flips this back as soon as there's signal again.
  const offlineNow = isOffline();
  if (offlineNow && isGet(options) && hasCache(path)) {
    // Saved copy right now; quietly try the server too, so the next visit is
    // fresh and a wrong "offline" can't stick (any answer flips it back).
    void doFetch<T>(path, { ...options, timeoutMs: OFFLINE_TRY_MS })
      .then((data) => {
        setOffline(false);
        writeCache(path, data);
      })
      .catch(() => undefined);
    return Promise.resolve(readCache<T>(path) as T);
  }
  // Nothing saved: still try, but don't hang for the full timeout.
  const opts = offlineNow
    ? { ...options, timeoutMs: Math.min(options.timeoutMs ?? OFFLINE_TRY_MS, OFFLINE_TRY_MS) }
    : options;
  const sent = trackedFetch<T>(path, opts).then(
    (data) => {
      setOffline(false);
      return data;
    },
    (err) => {
      // A hard failure (not our timeout) means no connection at all.
      if (err instanceof NetworkError && !err.timeout) setOffline(true);
      if (err instanceof ApiError) setOffline(false);
      throw err;
    },
  );
  if (isGet(options)) {
    // Remember every good answer; with no signal (or a server that won't
    // wake) give back the last one instead of an error.
    return sent.then(
      (data) => {
        writeCache(path, data);
        return data;
      },
      (err) => {
        if (err instanceof NetworkError && hasCache(path)) return readCache<T>(path) as T;
        throw err;
      },
    );
  }
  return sent;
}

function trackedFetch<T>(path: string, options: FetchOptions): Promise<T> {
  const key = writeKey(path, options);
  if (key) {
    const pending = inFlightWrites.get(key);
    if (pending) return pending as Promise<T>;
  }
  // Uploads show their own progress, and live-tracking pings run in the
  // background: neither should raise the global "connecting" bar.
  const quiet =
    options.bodyFactory != null || options.body instanceof FormData || path.startsWith("/api/tracking");
  const done = quiet ? () => undefined : trackRequest();
  const p = doFetch<T>(path, options).finally(() => {
    done();
    if (key) inFlightWrites.delete(key);
  });
  if (key) inFlightWrites.set(key, p);
  return p;
}

async function doFetch<T>(path: string, options: FetchOptions): Promise<T> {
  let res = await fetchWithTimeout(`${API_URL}${path}`, options);

  if (res.status === 401 && options.auth) {
    if (await tryRefresh()) {
      // Rebuild the request (and, for uploads, the FormData via bodyFactory)
      // so the retry sends a fresh body rather than an already-consumed stream.
      res = await fetchWithTimeout(`${API_URL}${path}`, options);
    }
  }

  if (!res.ok) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* no body */
    }
    throw new ApiError(res.status, data);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

function qs(filters: RouteFilters = {}): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  });
  const s = params.toString();
  return s ? `?${s}` : "";
}

// --- Routes ---
// The free Render instance sleeps when idle and takes up to ~1 min to wake,
// so the route list gets a longer bound than the 20 s default; otherwise a
// cold start would look like being offline.
const LIST_TIMEOUT_MS = 75_000;

export const listRoutes = (filters?: RouteFilters) =>
  apiFetch<Paginated<RouteListItem>>(`/api/routes/${qs(filters && dogQuery(filters))}`, {
    timeoutMs: LIST_TIMEOUT_MS,
  });

export const getRoute = (id: number | string, timeoutMs?: number) =>
  apiFetch<RouteDetail>(`/api/routes/${id}/`, timeoutMs ? { timeoutMs } : {});

// Accepts a factory so the body is rebuilt per attempt (a FormData file stream
// can be consumed by the first request; the 401-retry must send a fresh one).
export const createRoute = (data: () => FormData) =>
  apiFetch<RouteDetail>(`/api/routes/`, {
    method: "POST",
    bodyFactory: data,
    auth: true,
  });

// Owner-only metadata edit. Geometry/metrics stay server-computed.
export const updateRoute = (
  id: number,
  data: {
    title?: string;
    description?: string;
    activity_type?: string;
    difficulty?: string;
    route_type?: string;
    tags?: string[];
    is_public?: boolean;
  },
) =>
  apiFetch<RouteDetail>(`/api/routes/${id}/`, {
    method: "PATCH",
    body: data,
    auth: true,
  });

export const deleteRoute = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/`, { method: "DELETE", auth: true });

export const createRouteFromPath = (data: {
  title: string;
  description?: string;
  activity_type: string;
  path: [number, number][]; // [[lng, lat], ...]
  tags?: string[];
  is_public?: boolean;
}) => apiFetch<RouteDetail>(`/api/routes/`, { method: "POST", body: data, auth: true });

export const likeRoute = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/like/`, { method: "POST", auth: true });

export const unlikeRoute = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/like/`, { method: "DELETE", auth: true });

export const getComments = (id: number | string) =>
  apiFetch<Comment[]>(`/api/routes/${id}/comments/`);

export const postComment = (id: number, body: string) =>
  apiFetch<Comment>(`/api/routes/${id}/comments/`, {
    method: "POST",
    body: { body },
    auth: true,
  });

export const getReviews = (id: number | string) =>
  apiFetch<Review[]>(`/api/routes/${id}/reviews/`);

export const postReview = (id: number, rating: number, body = "") =>
  apiFetch<Review>(`/api/routes/${id}/reviews/`, {
    method: "POST",
    body: { rating, body },
    auth: true,
  });

export const deleteReview = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/reviews/`, { method: "DELETE", auth: true });

export const getConditions = (id: number | string) =>
  apiFetch<ConditionReport[]>(`/api/routes/${id}/conditions/`);

export const postCondition = (id: number, status: string, note = "") =>
  apiFetch<ConditionReport>(`/api/routes/${id}/conditions/`, {
    method: "POST",
    body: { status, note },
    auth: true,
  });

export const deleteCondition = (routeId: number, conditionId: number) =>
  apiFetch<void>(`/api/routes/${routeId}/conditions/${conditionId}/`, {
    method: "DELETE",
    auth: true,
  });

// --- Dogs: walkers' warnings, and the map facts a phone worked out ---
export const getDogReports = (id: number | string) =>
  apiFetch<DogReport[]>(`/api/routes/${id}/dog-reports/`);

export const postDogReport = (id: number, kind: DogReportKind, note = "", km?: number | null) =>
  apiFetch<DogReport>(`/api/routes/${id}/dog-reports/`, {
    method: "POST",
    body: { kind, note, km: km ?? null },
    auth: true,
  });

export const deleteDogReport = (routeId: number, reportId: number) =>
  apiFetch<void>(`/api/routes/${routeId}/dog-reports/${reportId}/`, {
    method: "DELETE",
    auth: true,
  });

/** Share what the map says for dogs on a route, so Explore can filter it. */
export const postDogInfo = (id: number, info: Record<string, unknown>) =>
  apiFetch<{ stored: boolean }>(`/api/routes/${id}/dog-info/`, {
    method: "POST",
    body: info,
    auth: true,
  });

export const getSaved = (page = 1) =>
  apiFetch<Paginated<RouteListItem>>(`/api/routes/saved/?page=${page}`, { auth: true });

export const saveRoute = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/save/`, { method: "POST", auth: true });

export const unsaveRoute = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/save/`, { method: "DELETE", auth: true });

export const deleteComment = (commentId: number) =>
  apiFetch<void>(`/api/comments/${commentId}/`, { method: "DELETE", auth: true });

export const listNotifications = (page = 1) =>
  apiFetch<Paginated<Notification>>(`/api/notifications/?page=${page}`, {
    auth: true,
  });

export const getUnreadCount = () =>
  apiFetch<{ count: number }>(`/api/notifications/unread_count/`, {
    auth: true,
  });

export const markNotificationsRead = () =>
  apiFetch<void>(`/api/notifications/mark_read/`, {
    method: "POST",
    auth: true,
  });

export const listMyCollections = () =>
  apiFetch<Paginated<Collection>>(`/api/collections/`, { auth: true });

export const createCollection = (data: {
  name: string;
  description?: string;
  is_public?: boolean;
}) =>
  apiFetch<Collection>(`/api/collections/`, {
    method: "POST",
    body: data,
    auth: true,
  });

export const getCollection = (id: number | string) =>
  apiFetch<CollectionDetail>(`/api/collections/${id}/`);

export const deleteCollection = (id: number) =>
  apiFetch<void>(`/api/collections/${id}/`, { method: "DELETE", auth: true });

export const addRouteToCollection = (collectionId: number, routeId: number) =>
  apiFetch<void>(`/api/collections/${collectionId}/routes/${routeId}/`, {
    method: "POST",
    auth: true,
  });

export const removeRouteFromCollection = (
  collectionId: number,
  routeId: number,
) =>
  apiFetch<void>(`/api/collections/${collectionId}/routes/${routeId}/`, {
    method: "DELETE",
    auth: true,
  });

export const getUserCollections = (username: string, page = 1) =>
  apiFetch<Paginated<Collection>>(
    `/api/users/${username}/collections/?page=${page}`,
  );

// --- Live tracking (premium) ---

export const startTrackingSession = (title?: string) =>
  apiFetch<TrackingSession>(`/api/tracking/sessions/`, {
    method: "POST",
    body: { title: title ?? "" },
    auth: true,
  });

export const postTrackingPings = (
  token: string,
  points: { lng: number; lat: number; altitude?: number | null }[],
) =>
  apiFetch<{ created: number }>(`/api/tracking/sessions/${token}/pings/`, {
    method: "POST",
    body: { points },
    auth: true,
  });

export const stopTrackingSession = (token: string) =>
  apiFetch<TrackingSession>(`/api/tracking/sessions/${token}/stop/`, {
    method: "POST",
    auth: true,
  });

// --- Moderation (report / block) ---

export const reportContent = (
  targetType: ReportTargetType,
  targetId: number,
  reason: ReportReason,
  note?: string,
) =>
  apiFetch<void>(`/api/reports/`, {
    method: "POST",
    body: { target_type: targetType, target_id: targetId, reason, note },
    auth: true,
  });

export const blockUser = (username: string) =>
  apiFetch<void>(`/api/blocks/`, {
    method: "POST",
    body: { username },
    auth: true,
  });

export const unblockUser = (username: string) =>
  apiFetch<void>(`/api/blocks/${username}/`, { method: "DELETE", auth: true });

export const listChallenges = () =>
  apiFetch<Paginated<Challenge>>(`/api/challenges/`);

/** Over: nothing to join any more. */
export const challengeOver = (c: Challenge, today = new Date()) =>
  c.end_date < `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

export interface ChallengeParticipation {
  id: number;
  challenge: number;
  user: number;
  progress: number;
  completed_at: string | null;
}

export const joinChallenge = (id: number) =>
  apiFetch<ChallengeParticipation>(`/api/challenges/${id}/join/`, {
    method: "POST",
    auth: true,
  });

// --- Auth / users ---
export const register = (data: {
  username: string;
  email: string;
  password: string;
  name?: string;
}) => apiFetch<User>(`/api/auth/register/`, { method: "POST", body: data });

export const login = (data: { username: string; password: string }) =>
  apiFetch<AuthTokens>(`/api/auth/login/`, { method: "POST", body: data });

// Exchange a provider ID token (from a native Google/Apple sign-in flow) for
// Rumio tokens. Pair with setTokens(), like login.
export const socialLogin = (provider: "google" | "apple", idToken: string) =>
  apiFetch<AuthTokens>(`/api/auth/social/`, {
    method: "POST",
    body: { provider, id_token: idToken },
  });

export const getMe = () => apiFetch<User>(`/api/auth/me/`, { auth: true });

// Register this device's Expo push token so the web's "send to phone" can
// reach it. Re-registering an existing token is idempotent server-side.
export const registerPushToken = (token: string, platform: string) =>
  apiFetch<void>(`/api/auth/me/push-token/`, {
    method: "POST",
    body: { token, platform },
    auth: true,
  });

// Forget this device's push token (on logout).
export const unregisterPushToken = (token: string) =>
  apiFetch<void>(`/api/auth/me/push-token/`, {
    method: "DELETE",
    body: { token },
    auth: true,
  });

// Blacklist the refresh token server-side, then clear local tokens.
export async function logout(): Promise<void> {
  if (refreshToken) {
    try {
      await apiFetch<void>(`/api/auth/logout/`, {
        method: "POST",
        body: { refresh: refreshToken },
        auth: true,
      });
    } catch {
      /* best effort */
    }
  }
  await clearTokens();
}

export const updateMe = (data: { name?: string; bio?: string }) =>
  apiFetch<User>(`/api/auth/me/`, { method: "PATCH", body: data, auth: true });

// Upload a new profile photo (multipart). Returns the refreshed profile.
// Takes a factory so the body is rebuilt for the 401-retry path.
export const updateAvatar = (avatar: () => FormData) =>
  apiFetch<User>(`/api/auth/me/`, {
    method: "PATCH",
    bodyFactory: avatar,
    auth: true,
  });

export const changePassword = (old_password: string, new_password: string) =>
  apiFetch<void>(`/api/auth/password/`, {
    method: "POST",
    body: { old_password, new_password },
    auth: true,
  });

// Request a password-reset email. The link in the email opens the web app to
// finish the reset. Always resolves (the API never reveals if the address
// exists).
export const requestPasswordReset = (email: string) =>
  apiFetch<void>(`/api/auth/password/reset/`, {
    method: "POST",
    body: { email },
  });

// Finish a password reset with the uid+token from the email link (deep link).
export const confirmPasswordReset = (
  uid: string,
  token: string,
  new_password: string,
) =>
  apiFetch<void>(`/api/auth/password/reset/confirm/`, {
    method: "POST",
    body: { uid, token, new_password },
  });

export const resendVerification = () =>
  apiFetch<void>(`/api/auth/verify-email/resend/`, {
    method: "POST",
    auth: true,
  });

// Permanently delete (anonymize) the current account. Routes/comments survive
// but are de-authored; all sessions are revoked server-side.
export const deleteAccount = () =>
  apiFetch<void>(`/api/auth/me/`, { method: "DELETE", auth: true });

// Fetch a JSON archive of the current user's data (GDPR portability).
export const exportMyData = () =>
  apiFetch<unknown>(`/api/auth/me/export/`, { method: "POST", auth: true });

// Confirm an email address with the uid+token from the verification email.
export const verifyEmail = (uid: string, token: string) =>
  apiFetch<{ email_verified: boolean }>(`/api/auth/verify-email/`, {
    method: "POST",
    body: { uid, token },
  });

// Authenticated so is_following reflects the current viewer (token attached
// when present; works anonymously too).
export const getUser = (username: string) =>
  apiFetch<User>(`/api/users/${username}/`, { auth: true });

export const followUser = (username: string) =>
  apiFetch<void>(`/api/users/${username}/follow/`, { method: "POST", auth: true });

export const unfollowUser = (username: string) =>
  apiFetch<void>(`/api/users/${username}/follow/`, { method: "DELETE", auth: true });

// Sent with the session when there is one: the server only includes a user's
// PRIVATE routes when the requester is that user.
export const getUserRoutes = (username: string, page = 1) =>
  apiFetch<Paginated<RouteListItem>>(`/api/users/${username}/routes/?page=${page}`, {
    auth: true,
  });

export const getUserStats = (username: string) =>
  apiFetch<UserStats>(`/api/users/${username}/stats/`);

export const getUserBadges = (username: string) =>
  apiFetch<UserBadges>(`/api/users/${username}/badges/`);

export const getUserCompleted = (username: string, page = 1) =>
  apiFetch<Paginated<RouteListItem>>(
    `/api/users/${username}/completed/?page=${page}`,
    { auth: true },
  );

// Auth attached so each listed user's is_following reflects the viewer (works
// anonymously too).
export const getFollowers = (username: string, page = 1) =>
  apiFetch<Paginated<User>>(`/api/users/${username}/followers/?page=${page}`, {
    auth: true,
  });

export const getFollowing = (username: string, page = 1) =>
  apiFetch<Paginated<User>>(`/api/users/${username}/following/?page=${page}`, {
    auth: true,
  });

/** Mark a route as done. ``durationMin`` (start to finish, stops included)
 *  feeds "lo que tarda la gente"; it's dropped when implausible. */
export const completeRoute = (id: number, note = "", durationMin?: number) =>
  apiFetch<void>(`/api/routes/${id}/complete/`, {
    method: "POST",
    body:
      durationMin != null && durationMin >= 5 && durationMin <= 3 * 24 * 60
        ? { note, duration_min: Math.round(durationMin) }
        : { note },
    auth: true,
  });

export const uncompleteRoute = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/complete/`, {
    method: "DELETE",
    auth: true,
  });

export const getCompletions = (id: number | string) =>
  apiFetch<Completion[]>(`/api/routes/${id}/complete/`);

export const getNearbyRoutes = (id: number | string) =>
  apiFetch<RouteListItem[]>(`/api/routes/${id}/nearby/`);

export const getPopularRoutes = () =>
  apiFetch<RouteListItem[]>(`/api/routes/popular/`);

// Routes from people the current user follows, newest first.
export const getFeed = (page = 1) =>
  apiFetch<Paginated<RouteListItem>>(`/api/routes/feed/?page=${page}`, {
    auth: true,
  });

// Weighted, grid-snapped [lat, lng, weight] points of public-route starts.
export const getHeatmap = () => apiFetch<HeatPoint[]>(`/api/routes/heatmap/`);

export const getWaypoints = (id: number | string, timeoutMs?: number) =>
  apiFetch<Waypoint[]>(`/api/routes/${id}/waypoints/`, timeoutMs ? { timeoutMs } : {});

// Add a waypoint to a route the caller owns. `point` is [lng, lat].
export const createWaypoint = (
  id: number,
  data: {
    name: string;
    description?: string;
    point: [number, number];
    photo?: { uri: string; name: string; type: string };
  },
) => {
  // With a photo we must send multipart; the geometry field then arrives as a
  // stringified GeoJSON value, which DRF's GeometryField parses.
  if (data.photo) {
    const photo = data.photo;
    // Rebuild the multipart body per attempt so a 401-retry re-reads the file.
    const makeForm = () => {
      const form = new FormData();
      form.append("name", data.name);
      form.append("description", data.description ?? "");
      form.append(
        "point",
        JSON.stringify({ type: "Point", coordinates: data.point }),
      );
      // A real File (Blob), not a {uri,name,type} descriptor — Expo SDK 56
      // rejects the latter with "Unsupported FormDataPart implementation".
      form.append("photo", new File(photo.uri) as unknown as Blob, photo.name);
      return form;
    };
    return apiFetch<Waypoint>(`/api/routes/${id}/waypoints/`, {
      method: "POST",
      bodyFactory: makeForm,
      auth: true,
    });
  }
  return apiFetch<Waypoint>(`/api/routes/${id}/waypoints/`, {
    method: "POST",
    body: {
      name: data.name,
      description: data.description ?? "",
      point: { type: "Point", coordinates: data.point },
    },
    auth: true,
  });
};

export const getRoutePhotos = (id: number | string, signal?: AbortSignal) =>
  apiFetch<RoutePhoto[]>(`/api/routes/${id}/photos/`, { signal });

export const uploadRoutePhoto = (id: number, photo: () => FormData) =>
  apiFetch<RoutePhoto>(`/api/routes/${id}/photos/`, {
    method: "POST",
    bodyFactory: photo,
    auth: true,
  });

// Attach a photo to one of the caller's own completions (trip report).
export const uploadCompletionPhoto = (
  completionId: number,
  photo: () => FormData,
) =>
  apiFetch<CompletionPhoto>(`/api/completions/${completionId}/photos/`, {
    method: "POST",
    bodyFactory: photo,
    auth: true,
  });
