/** @type {import('next').NextConfig} */

// The Content-Security-Policy is set per-request in middleware.ts so it can
// carry a per-request nonce and drop 'unsafe-inline' from script-src. The
// remaining (static) security headers live here.
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
let apiHost = "localhost";
let apiProtocol = "http";
try {
  const u = new URL(apiUrl);
  apiHost = u.hostname;
  apiProtocol = u.protocol.replace(":", "");
} catch {
  /* keep fallback */
}

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  // The map "locate me" control uses the Geolocation API.
  { key: "Permissions-Policy", value: "geolocation=(self), microphone=(), camera=()" },
];

const nextConfig = {
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      // API / media origin (route thumbnails, avatars, uploaded photos).
      {
        protocol: apiProtocol === "https" ? "https" : "http",
        hostname: apiHost,
      },
      // Common remote upload/CDN hosts for user-supplied imagery.
      { protocol: "https", hostname: "**.amazonaws.com" },
      { protocol: "https", hostname: "**.cloudfront.net" },
      // Cloudflare R2 — route thumbnails/photos are served from the bucket's
      // public r2.dev domain (pub-<hash>.r2.dev) in production.
      { protocol: "https", hostname: "**.r2.dev" },
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Apple fetches the App Site Association file (used for iOS Universal
      // Links into the mobile app) over https and expects JSON. The file has no
      // extension, so pin the content type explicitly — Next would otherwise
      // serve it as application/octet-stream.
      {
        source: "/.well-known/apple-app-site-association",
        headers: [{ key: "Content-Type", value: "application/json" }],
      },
    ];
  },
};

export default nextConfig;
