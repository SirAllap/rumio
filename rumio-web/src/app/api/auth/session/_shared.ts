// Server-only helpers for the auth BFF (Backend-for-Frontend).
//
// Why a BFF: the web app (Vercel) and the API (Render) are cross-site, so a
// refresh cookie set by the API with SameSite=Lax would never be sent from the
// web origin, and SameSite=None would demand full CSRF machinery. Instead these
// Next.js route handlers — served from the web app's OWN origin — hold the
// refresh token in a first-party, httpOnly cookie the browser can't read, and
// proxy login/refresh/logout to the API server-side. The browser only ever
// holds the short-lived access token in memory, so an XSS can't exfiltrate a
// long-lived credential.
import type { NextRequest } from "next/server";

// Server-side API base. NEXT_PUBLIC_API_URL is inlined at build time and works
// here too; API_URL allows a server-only override.
export const API_URL =
  process.env.API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:8000";

export const REFRESH_COOKIE = "rumio_rt";
const COOKIE_PATH = "/api/auth/session";

// Matches REFRESH_TOKEN_LIFETIME on the backend (365 days).
const REFRESH_MAX_AGE = 60 * 60 * 24 * 365;

export function refreshCookie(value: string) {
  return {
    name: REFRESH_COOKIE,
    value,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: COOKIE_PATH,
    maxAge: REFRESH_MAX_AGE,
  };
}

export const clearCookie = { name: REFRESH_COOKIE, path: COOKIE_PATH };

// Defense-in-depth against CSRF on top of SameSite=Lax: reject cross-origin
// posts. Same-origin fetches either omit Origin or send our own host.
export function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}
