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

export function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");

  // In dev, Next injects eval-based HMR/runtime helpers, so 'unsafe-eval' is
  // required locally; production stays strict.
  const scriptSrc =
    process.env.NODE_ENV === "development"
      ? `script-src 'self' 'nonce-${nonce}' 'unsafe-eval'`
      : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`;

  const csp = [
    "default-src 'self'",
    scriptSrc,
    // Leaflet/Recharts inject inline styles; no nonce pipeline for styles.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${apiOrigin}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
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
