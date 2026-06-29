import type {
  AuthTokens,
  Challenge,
  Collection,
  CollectionDetail,
  Comment,
  Completion,
  CompletionPhoto,
  ConditionReport,
  Notification,
  Paginated,
  Review,
  RouteDetail,
  RouteFilters,
  RouteListItem,
  User,
  UserBadges,
  UserStats,
} from "./types";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

const ACCESS_KEY = "rumio_access";
const REFRESH_KEY = "rumio_refresh";

/**
 * Transport-agnostic token store contract. The web client backs it with
 * localStorage (below); the mobile client backs the same shape with
 * expo-secure-store. Keeping this an explicit interface makes the shared
 * refresh/retry contract (see #158) easy to factor out into a common package
 * later — the only thing that differs between platforms is this store.
 */
export interface TokenStore {
  readonly access: string | null;
  readonly refresh: string | null;
  set(tokens: AuthTokens): void;
  setAccess(access: string): void;
  setRefresh(refresh: string): void;
  clear(): void;
}

/**
 * SECURITY NOTE (#98): tokens currently live in localStorage, which is
 * readable by any script on the origin — an XSS can exfiltrate the long-lived
 * refresh token and mint access tokens for its full lifetime. The durable fix
 * is for the API to issue HttpOnly; Secure; SameSite cookies (server-side work
 * coordinated with the API team), after which this store can be removed.
 * Until then we (a) keep all token access funnelled through this single store,
 * and (b) propagate clears across tabs via a `storage` listener so a logout or
 * a failed refresh in one tab signs the others out too.
 */
export const tokenStore: TokenStore = {
  get access() {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh() {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(REFRESH_KEY);
  },
  set(tokens: AuthTokens) {
    localStorage.setItem(ACCESS_KEY, tokens.access);
    localStorage.setItem(REFRESH_KEY, tokens.refresh);
  },
  setAccess(access: string) {
    localStorage.setItem(ACCESS_KEY, access);
  },
  setRefresh(refresh: string) {
    localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear() {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

type StorageListener = () => void;
const storageListeners = new Set<StorageListener>();

/**
 * Subscribe to cross-tab token changes. Fires when another tab clears or
 * rotates the access token (logout/rotation propagation, #98). Returns an
 * unsubscribe function. No-op on the server.
 */
export function onTokenChange(listener: StorageListener): () => void {
  storageListeners.add(listener);
  return () => storageListeners.delete(listener);
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === ACCESS_KEY || e.key === REFRESH_KEY || e.key === null) {
      storageListeners.forEach((l) => l());
    }
  });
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

interface FetchOptions extends Omit<RequestInit, "body"> {
  body?: BodyInit | Record<string, unknown> | FormData;
  auth?: boolean;
}

async function rawFetch(path: string, options: FetchOptions, token?: string | null) {
  const headers = new Headers(options.headers);
  let body = options.body as BodyInit | undefined;

  if (body && !(body instanceof FormData) && typeof body === "object") {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  return fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    body,
    cache: options.cache ?? "no-store",
  });
}

// Single in-flight refresh shared by all callers. Without this, concurrent 401s
// each refresh; with refresh-token rotation the first one invalidates the rest,
// logging the user out.
//
// NOTE (#158): rumio-mobile/src/lib/api.ts carries a near-identical copy of
// this refresh/retry machinery, differing only in its token store
// (expo-secure-store vs localStorage). Keep the two in sync; the long-term fix
// is to extract this transport-agnostic core into a shared package
// parameterized by the TokenStore interface above.
let refreshing: Promise<string | null> | null = null;

function tryRefresh(): Promise<string | null> {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function doRefresh(): Promise<string | null> {
  const refresh = tokenStore.refresh;
  if (!refresh) return null;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    });
  } catch {
    // Network error — don't clear tokens; let the caller fail and retry later.
    return null;
  }
  if (!res.ok) {
    tokenStore.clear();
    return null;
  }
  const data = (await res.json()) as { access: string; refresh?: string };
  tokenStore.setAccess(data.access);
  // Refresh tokens rotate server-side; persist the new one.
  if (data.refresh) tokenStore.setRefresh(data.refresh);
  return data.access;
}

export async function apiFetch<T>(
  path: string,
  options: FetchOptions = {}
): Promise<T> {
  const useAuth = options.auth ?? false;
  let token = useAuth ? tokenStore.access : null;

  let res = await rawFetch(path, options, token);

  // Refresh-and-retry once on a 401 when we have a refresh token (client only).
  if (res.status === 401 && useAuth && typeof window !== "undefined") {
    token = await tryRefresh();
    if (token) res = await rawFetch(path, options, token);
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
export const listRoutes = (filters?: RouteFilters) =>
  apiFetch<Paginated<RouteListItem>>(`/api/routes/${qs(filters)}`);

export const getRoute = (id: number | string) =>
  apiFetch<RouteDetail>(`/api/routes/${id}/`);

// Authenticated fetch so per-user fields (is_liked/is_saved) are populated.
export const getMyRouteState = (id: number | string) =>
  apiFetch<RouteDetail>(`/api/routes/${id}/`, { auth: true });

export const updateRoute = (
  id: number | string,
  data: Partial<{ title: string; description: string; activity_type: string; is_public: boolean }>
) => apiFetch<RouteDetail>(`/api/routes/${id}/`, { method: "PATCH", body: data, auth: true });

export const deleteRoute = (id: number | string) =>
  apiFetch<void>(`/api/routes/${id}/`, { method: "DELETE", auth: true });

export const getFeed = () =>
  apiFetch<Paginated<RouteListItem>>(`/api/routes/feed/`, { auth: true });

export const getHeatmap = () =>
  apiFetch<[number, number, number][]>(`/api/routes/heatmap/`);

export const addRoutePhoto = (id: number | string, data: FormData) =>
  apiFetch<unknown>(`/api/routes/${id}/photos/`, { method: "POST", body: data, auth: true });

export const createRoute = (data: FormData) =>
  apiFetch<RouteDetail>(`/api/routes/`, { method: "POST", body: data, auth: true });

export const createRouteFromPath = (data: {
  title: string;
  description?: string;
  activity_type: string;
  is_public?: boolean;
  tags?: string[];
  path: [number, number][]; // [[lng, lat], ...]
}) => apiFetch<RouteDetail>(`/api/routes/`, { method: "POST", body: data, auth: true });

export const likeRoute = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/like/`, { method: "POST", auth: true });

export const unlikeRoute = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/like/`, { method: "DELETE", auth: true });

export const saveRoute = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/save/`, { method: "POST", auth: true });

export const unsaveRoute = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/save/`, { method: "DELETE", auth: true });

export const getSaved = (page = 1) =>
  apiFetch<Paginated<RouteListItem>>(`/api/routes/saved/?page=${page}`, { auth: true });

export const getComments = (id: number | string) =>
  apiFetch<Comment[]>(`/api/routes/${id}/comments/`);

export const postComment = (id: number, body: string) =>
  apiFetch<Comment>(`/api/routes/${id}/comments/`, {
    method: "POST",
    body: { body },
    auth: true,
  });

export const deleteComment = (commentId: number) =>
  apiFetch<void>(`/api/comments/${commentId}/`, { method: "DELETE", auth: true });

export const getReviews = (id: number | string) =>
  apiFetch<Review[]>(`/api/routes/${id}/reviews/`);

export const postReview = (id: number, rating: number, body?: string) =>
  apiFetch<Review>(`/api/routes/${id}/reviews/`, {
    method: "POST",
    body: { rating, body: body ?? "" },
    auth: true,
  });

export const deleteReview = (id: number) =>
  apiFetch<void>(`/api/routes/${id}/reviews/`, { method: "DELETE", auth: true });

export const getConditions = (id: number | string) =>
  apiFetch<ConditionReport[]>(`/api/routes/${id}/conditions/`);

export const postCondition = (id: number, status: string, note?: string) =>
  apiFetch<ConditionReport>(`/api/routes/${id}/conditions/`, {
    method: "POST",
    body: { status, note: note ?? "" },
    auth: true,
  });

export const completeRoute = (id: number, note?: string) =>
  apiFetch<Completion>(`/api/routes/${id}/complete/`, {
    method: "POST",
    body: { note: note ?? "" },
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

export const addCompletionPhoto = (completionId: number, data: FormData) =>
  apiFetch<CompletionPhoto>(`/api/completions/${completionId}/photos/`, {
    method: "POST",
    body: data,
    auth: true,
  });

export const gpxDownloadUrl = (id: number | string) =>
  `${API_URL}/api/routes/${id}/gpx/`;

export const kmlDownloadUrl = (id: number | string) =>
  `${API_URL}/api/routes/${id}/kml/`;

// --- Users ---
export const getUser = (username: string) =>
  apiFetch<User>(`/api/users/${username}/`);

// Authenticated fetch so is_following reflects the current viewer.
export const getUserState = (username: string) =>
  apiFetch<User>(`/api/users/${username}/`, { auth: true });

export const getUserRoutes = (username: string, page = 1) =>
  apiFetch<Paginated<RouteListItem>>(`/api/users/${username}/routes/?page=${page}`);

export const getUserStats = (username: string) =>
  apiFetch<UserStats>(`/api/users/${username}/stats/`);

export const getUserBadges = (username: string) =>
  apiFetch<UserBadges>(`/api/users/${username}/badges/`);

export const getUserCompleted = (username: string, page = 1) =>
  apiFetch<Paginated<RouteListItem>>(
    `/api/users/${username}/completed/?page=${page}`,
  );

export const getFollowers = (username: string, page = 1) =>
  apiFetch<Paginated<User>>(`/api/users/${username}/followers/?page=${page}`);

export const getFollowing = (username: string, page = 1) =>
  apiFetch<Paginated<User>>(`/api/users/${username}/following/?page=${page}`);

export const followUser = (username: string) =>
  apiFetch<void>(`/api/users/${username}/follow/`, { method: "POST", auth: true });

export const unfollowUser = (username: string) =>
  apiFetch<void>(`/api/users/${username}/follow/`, { method: "DELETE", auth: true });

// --- Collections / lists ---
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

// --- Notifications ---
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

// --- Challenges ---
export const listChallenges = () =>
  apiFetch<Paginated<Challenge>>(`/api/challenges/`);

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

// --- Auth ---
export const register = (data: {
  username: string;
  email: string;
  password: string;
  name?: string;
}) => apiFetch<User>(`/api/auth/register/`, { method: "POST", body: data });

export const login = (data: { username: string; password: string }) =>
  apiFetch<AuthTokens>(`/api/auth/login/`, { method: "POST", body: data });

export const getMe = () => apiFetch<User>(`/api/auth/me/`, { auth: true });

// Blacklist the refresh token server-side, then clear local tokens.
export async function logout(): Promise<void> {
  const refresh = tokenStore.refresh;
  if (refresh) {
    try {
      await apiFetch<void>(`/api/auth/logout/`, {
        method: "POST",
        body: { refresh },
        auth: true,
      });
    } catch {
      /* best effort */
    }
  }
  tokenStore.clear();
}

export const updateMe = (data: FormData) =>
  apiFetch<User>(`/api/auth/me/`, { method: "PATCH", body: data, auth: true });

export const changePassword = (old_password: string, new_password: string) =>
  apiFetch<void>(`/api/auth/password/`, {
    method: "POST",
    body: { old_password, new_password },
    auth: true,
  });
