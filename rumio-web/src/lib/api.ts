import type {
  Challenge,
  Collection,
  CollectionDetail,
  Comment,
  Completion,
  CompletionPhoto,
  ConditionReport,
  ModerationActionLog,
  ModerationReport,
  Notification,
  Paginated,
  Review,
  RouteDetail,
  ReportReason,
  ReportTargetType,
  RouteFilters,
  RouteListItem,
  TrackingSession,
  User,
  UserBadges,
  UserStats,
} from "./types";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// The refresh token lives in a first-party, httpOnly cookie managed by the BFF
// route handlers under /api/auth/session/* — it is never readable by JS, so an
// XSS can't exfiltrate a long-lived credential. The access token is held in
// memory only (lost on reload, then re-minted via a silent refresh). A
// non-sensitive flag in localStorage records that a session cookie likely
// exists, so we only attempt a silent refresh for users who have logged in —
// and so a login/logout in one tab propagates to the others (#98).
const SESSION_FLAG = "rumio_session";

let accessToken: string | null = null;

export interface TokenStore {
  access: string | null;
  /** Has the user logged in on this device (a refresh cookie probably exists)? */
  hasSession(): boolean;
  markSession(): void;
  clear(): void;
}

export const tokenStore: TokenStore = {
  get access() {
    return accessToken;
  },
  set access(value: string | null) {
    accessToken = value;
  },
  hasSession() {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(SESSION_FLAG) === "1";
  },
  markSession() {
    if (typeof window !== "undefined") localStorage.setItem(SESSION_FLAG, "1");
  },
  clear() {
    accessToken = null;
    if (typeof window !== "undefined") {
      localStorage.removeItem(SESSION_FLAG);
      // Clean up tokens left by the pre-cookie (localStorage) auth scheme.
      localStorage.removeItem("rumio_access");
      localStorage.removeItem("rumio_refresh");
    }
  },
};

type StorageListener = () => void;
const storageListeners = new Set<StorageListener>();

/**
 * Subscribe to cross-tab session changes. Fires when another tab logs in or out
 * (the session flag changes), so all tabs re-sync their auth state (#98).
 * Returns an unsubscribe function. No-op on the server.
 */
export function onTokenChange(listener: StorageListener): () => void {
  storageListeners.add(listener);
  return () => storageListeners.delete(listener);
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === SESSION_FLAG || e.key === null) {
      // Another tab logged out (flag removed) → drop our in-memory access so we
      // re-sync as logged out; the shared refresh cookie is gone too.
      if (e.newValue === null) accessToken = null;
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
// NOTE (#158): the mobile client (rumio-mobile/src/lib/api.ts) has its own
// refresh implementation. Only the single-flight + retry-once-on-401 *pattern*
// below is shared; the transports are intentionally different — web refreshes
// via a same-origin BFF call carrying an httpOnly cookie (no token ever in JS),
// while mobile POSTs a secure-store refresh token to the API directly. A shared
// package would couple two divergent flows across two bundlers (Next vs Metro)
// to dedupe ~10 lines of boilerplate — net negative, so they stay separate. If
// you change the single-flight/retry behaviour, mirror it in the other client.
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
  if (typeof window === "undefined") return null;
  let res: Response;
  try {
    // Same-origin BFF call; the httpOnly refresh cookie rides along.
    res = await fetch(`/api/auth/session/refresh`, {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // Network error — don't clear state; let the caller fail and retry later.
    return null;
  }
  if (res.status === 502) return null; // upstream blip, keep the session
  if (!res.ok) {
    tokenStore.clear();
    return null;
  }
  const data = (await res.json()) as { access: string };
  tokenStore.access = data.access;
  tokenStore.markSession();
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

// Public live-tracking session, read by share token (no auth required).
export const getTrackingSession = (token: string) =>
  apiFetch<TrackingSession>(`/api/tracking/sessions/${token}/`);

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

/** Push this route to the signed-in user's phone(s) to open in the Rumio app. */
export const sendRouteToPhone = (id: number | string) =>
  apiFetch<{ sent: number }>(`/api/routes/${id}/send_to_phone/`, {
    method: "POST",
    auth: true,
  });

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

// Log in through the BFF: it sets the httpOnly refresh cookie and returns only
// the access token, which we keep in memory.
export async function login(data: {
  username: string;
  password: string;
}): Promise<void> {
  const res = await fetch(`/api/auth/session/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    credentials: "include",
  });
  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* no body */
    }
    throw new ApiError(res.status, body);
  }
  const { access } = (await res.json()) as { access: string };
  tokenStore.access = access;
  tokenStore.markSession();
}

// Sign in with a provider ID token (e.g. from Google Identity Services). Goes
// through the BFF so the refresh token lands in the httpOnly cookie, exactly
// like password login.
export async function socialLogin(
  provider: "google" | "apple",
  idToken: string,
): Promise<void> {
  const res = await fetch(`/api/auth/session/social`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ provider, id_token: idToken }),
    credentials: "include",
  });
  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* no body */
    }
    throw new ApiError(res.status, body);
  }
  const { access } = (await res.json()) as { access: string };
  tokenStore.access = access;
  tokenStore.markSession();
}

export const getMe = () => apiFetch<User>(`/api/auth/me/`, { auth: true });

// Blacklist the session server-side (via the BFF), then clear local state.
export async function logout(): Promise<void> {
  try {
    await fetch(`/api/auth/session/logout`, {
      method: "POST",
      credentials: "include",
    });
  } catch {
    /* best effort */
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

// Request a password-reset email. Always resolves (the API never reveals
// whether the address exists).
export const requestPasswordReset = (email: string) =>
  apiFetch<void>(`/api/auth/password/reset/`, {
    method: "POST",
    body: { email },
  });

export const confirmPasswordReset = (
  uid: string,
  token: string,
  new_password: string,
) =>
  apiFetch<void>(`/api/auth/password/reset/confirm/`, {
    method: "POST",
    body: { uid, token, new_password },
  });

export const verifyEmail = (uid: string, token: string) =>
  apiFetch<{ email_verified: boolean }>(`/api/auth/verify-email/`, {
    method: "POST",
    body: { uid, token },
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

// Download a JSON archive of the current user's data (GDPR portability).
export const exportMyData = () =>
  apiFetch<unknown>(`/api/auth/me/export/`, { method: "POST", auth: true });

// --- Moderation (staff-gated; the API enforces IsModerator/IsSuperuser) -------

export interface ReportFilters {
  status?: string;
  reason?: string;
  type?: string;
}

export const listReports = (filters: ReportFilters = {}) => {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => {
    if (v) params.set(k, v);
  });
  const s = params.toString();
  return apiFetch<Paginated<ModerationReport>>(
    `/api/moderation/reports/${s ? `?${s}` : ""}`,
    { auth: true },
  );
};

export const listModerationActions = () =>
  apiFetch<Paginated<ModerationActionLog>>(`/api/moderation/actions/`, { auth: true });

export const resolveReport = (
  id: number,
  status: "reviewed" | "actioned" | "dismissed",
  note?: string,
) =>
  apiFetch<{ status: string }>(`/api/moderation/reports/${id}/resolve/`, {
    method: "POST",
    body: { status, note },
    auth: true,
  });

export const hideContent = (
  target_type: "route" | "comment" | "route_photo" | "completion_photo",
  target_id: number,
  reason?: string,
) =>
  apiFetch<{ hidden: boolean }>(`/api/moderation/hide/`, {
    method: "POST",
    body: { target_type, target_id, reason },
    auth: true,
  });

export const restoreContent = (
  target_type: "route" | "comment" | "route_photo" | "completion_photo",
  target_id: number,
) =>
  apiFetch<{ hidden: boolean }>(`/api/moderation/restore/`, {
    method: "POST",
    body: { target_type, target_id },
    auth: true,
  });

export const removePhoto = (
  photo_type: "route_photo" | "completion_photo",
  photo_id: number,
  reason?: string,
) =>
  apiFetch<{ removed: boolean }>(`/api/moderation/photos/remove/`, {
    method: "POST",
    body: { photo_type, photo_id, reason },
    auth: true,
  });

export const suspendUser = (username: string, reason?: string) =>
  apiFetch<{ is_active: boolean }>(`/api/moderation/users/${username}/suspend/`, {
    method: "POST",
    body: { reason },
    auth: true,
  });

export const purgeContent = (
  target_type: "route" | "comment" | "route_photo" | "completion_photo",
  target_id: number,
  reason?: string,
) =>
  apiFetch<{ purged: boolean }>(`/api/moderation/purge/`, {
    method: "POST",
    body: { target_type, target_id, reason },
    auth: true,
  });
