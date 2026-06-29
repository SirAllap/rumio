import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Build a per-request nonce-based Content-Security-Policy. Using a nonce lets
// us drop 'unsafe-inline' from script-src: Next.js detects the nonce on the
// request's CSP header and stamps it onto its own bootstrap/hydration scripts,
// and we forward the same nonce to our theme-init script in the layout.
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
let apiOrigin = "http://localhost:8000";
try {
  apiOrigin = new URL(apiUrl).origin;
} catch {
  /* keep fallback */
}

// "Sign in with Google" (Google Identity Services) is only wired up when a
// client id is configured; open the CSP to Google just in that case so the
// default policy stays tight. Under prod's strict-dynamic, the host in
// script-src is ignored (the nonce'd <Script> loads GIS), but it's needed in
// dev; connect-src/frame-src are needed for GIS's fetches and button iframe.
const googleEnabled = Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);
const GSI = "https://accounts.google.com";

export function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");

  // In dev, Next injects eval-based HMR/runtime helpers, so 'unsafe-eval' is
  // required locally; production stays strict.
  const gsiScript = googleEnabled ? ` ${GSI}/gsi/client` : "";
  const scriptSrc =
    process.env.NODE_ENV === "development"
      ? `script-src 'self' 'nonce-${nonce}' 'unsafe-eval'${gsiScript}`
      : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${gsiScript}`;

  const csp = [
    "default-src 'self'",
    scriptSrc,
    // Leaflet/Recharts inject inline styles; no nonce pipeline for styles.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${apiOrigin}${googleEnabled ? ` ${GSI}` : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-src 'self'${googleEnabled ? ` ${GSI}` : ""}`,
    "frame-ancestors 'self'",
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    // Run on every path except static assets and image optimization, which
    // don't execute scripts and don't need a per-request nonce.
    {
      source:
        "/((?!_next/static|_next/image|favicon.ico|theme-init.js|sw.js|offline.html).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
