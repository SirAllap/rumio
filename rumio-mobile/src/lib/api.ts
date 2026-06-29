import * as SecureStore from "expo-secure-store";

import { API_URL } from "./config";
import type {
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
  RouteListItem,
  RoutePhoto,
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

/** Flatten a DRF error response into a readable sentence for the user. */
export function errorMessage(
  err: unknown,
  fallback = "Something went wrong. Please try again."
): string {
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
  auth?: boolean;
}

function buildRequest(options: FetchOptions): RequestInit {
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;

  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  if (options.auth && accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }
  return { method: options.method ?? "GET", headers, body };
}

// Single in-flight refresh shared by all callers. Without this, concurrent 401s
// each refresh; with refresh-token rotation the first one invalidates the rest,
// logging the user out.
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
    res = await fetch(`${API_URL}/api/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh: refreshToken }),
    });
  } catch {
    // Network error — keep tokens; let the caller fail and retry later.
    return false;
  }
  if (!res.ok) {
    await clearTokens();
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

export async function apiFetch<T>(
  path: string,
  options: FetchOptions = {}
): Promise<T> {
  let res = await fetch(`${API_URL}${path}`, buildRequest(options));

  if (res.status === 401 && options.auth) {
    if (await tryRefresh()) {
      res = await fetch(`${API_URL}${path}`, buildRequest(options));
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
export const listRoutes = (filters?: RouteFilters) =>
  apiFetch<Paginated<RouteListItem>>(`/api/routes/${qs(filters)}`);

export const getRoute = (id: number | string) =>
  apiFetch<RouteDetail>(`/api/routes/${id}/`);

export const createRoute = (data: FormData) =>
  apiFetch<RouteDetail>(`/api/routes/`, { method: "POST", body: data, auth: true });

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
export const updateAvatar = (avatar: FormData) =>
  apiFetch<User>(`/api/auth/me/`, { method: "PATCH", body: avatar, auth: true });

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

export const resendVerification = () =>
  apiFetch<void>(`/api/auth/verify-email/resend/`, {
    method: "POST",
    auth: true,
  });

// Authenticated so is_following reflects the current viewer (token attached
// when present; works anonymously too).
export const getUser = (username: string) =>
  apiFetch<User>(`/api/users/${username}/`, { auth: true });

export const followUser = (username: string) =>
  apiFetch<void>(`/api/users/${username}/follow/`, { method: "POST", auth: true });

export const unfollowUser = (username: string) =>
  apiFetch<void>(`/api/users/${username}/follow/`, { method: "DELETE", auth: true });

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

export const completeRoute = (id: number, note = "") =>
  apiFetch<void>(`/api/routes/${id}/complete/`, {
    method: "POST",
    body: { note },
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

export const getWaypoints = (id: number | string) =>
  apiFetch<Waypoint[]>(`/api/routes/${id}/waypoints/`);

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
    const form = new FormData();
    form.append("name", data.name);
    form.append("description", data.description ?? "");
    form.append(
      "point",
      JSON.stringify({ type: "Point", coordinates: data.point }),
    );
    form.append("photo", {
      uri: data.photo.uri,
      name: data.photo.name,
      type: data.photo.type,
    } as unknown as Blob);
    return apiFetch<Waypoint>(`/api/routes/${id}/waypoints/`, {
      method: "POST",
      body: form,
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

export const getRoutePhotos = (id: number | string) =>
  apiFetch<RoutePhoto[]>(`/api/routes/${id}/photos/`);

export const uploadRoutePhoto = (id: number, photo: FormData) =>
  apiFetch<RoutePhoto>(`/api/routes/${id}/photos/`, {
    method: "POST",
    body: photo,
    auth: true,
  });

// Attach a photo to one of the caller's own completions (trip report).
export const uploadCompletionPhoto = (completionId: number, photo: FormData) =>
  apiFetch<CompletionPhoto>(`/api/completions/${completionId}/photos/`, {
    method: "POST",
    body: photo,
    auth: true,
  });
