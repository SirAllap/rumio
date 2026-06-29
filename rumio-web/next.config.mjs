/** @type {import('next').NextConfig} */

// Allow client-side requests only to ourselves and the Rumio API, so an
// injected script can't exfiltrate tokens via fetch/XHR/beacon.
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
let apiOrigin = "http://localhost:8000";
try {
  apiOrigin = new URL(apiUrl).origin;
} catch {
  /* keep fallback */
}

// Google Identity Services (Sign in with Google) is only wired up when a client
// id is configured; allow its script/connect/frame origins just in that case so
// the default CSP stays tight.
const googleEnabled = Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID);
const gsiScript = googleEnabled ? " https://accounts.google.com/gsi/client" : "";
const gsiConnect = googleEnabled ? " https://accounts.google.com" : "";
const gsiFrame = googleEnabled ? " https://accounts.google.com" : "";

// Pragmatic CSP for a maps app: 'unsafe-inline' is required for Next's bootstrap
// scripts and Leaflet/Recharts inline styles (no nonce pipeline). The tight
// connect-src is the meaningful protection for token exfiltration; img-src
// stays broad for OSM tiles and remote route thumbnails/photos.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${gsiScript}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin}${gsiConnect}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  `frame-src 'self'${gsiFrame}`,
  "frame-ancestors 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  // The map "locate me" control uses the Geolocation API.
  { key: "Permissions-Policy", value: "geolocation=(self), microphone=(), camera=()" },
];

const nextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
