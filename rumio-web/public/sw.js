// Rumio service worker.
//
// Strategy:
//   - Navigations: network-first, fall back to the cached offline page.
//   - Genuinely static, immutable assets (/_next/static, fonts, icons):
//     stale-while-revalidate, with a bounded cache (max entries + age trim).
//   - Everything else (RSC/data fetches, API calls, dynamic responses):
//     NOT cached — pass straight through to the network so users never see
//     stale route lists/details after a content change or deploy (#165).
const VERSION = "v2";
const STATIC_CACHE = `rumio-static-${VERSION}`;
const OFFLINE_URL = "/offline.html";

// Bound the static cache so it can't grow unbounded within a version (#166).
const MAX_ENTRIES = 80;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// Precache the offline page plus a minimal app shell so a cold offline load
// isn't completely bare (#167).
const PRECACHE = [OFFLINE_URL, "/icons/icon-192.png", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      // Best-effort: don't fail install if an optional shell asset is missing.
      Promise.allSettled(PRECACHE.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== STATIC_CACHE).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Is this request for an immutable static asset we can safely cache?
function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/fonts/") ||
    /\.(?:woff2?|ttf|otf|png|jpg|jpeg|gif|svg|webp|avif|ico)$/.test(url.pathname)
  );
}

// Is this a Next.js RSC / data fetch? Those must never be cached (#165).
function isRscRequest(request, url) {
  return (
    request.headers.get("RSC") === "1" ||
    request.headers.has("Next-Url") ||
    url.searchParams.has("_rsc")
  );
}

// Trim the cache to MAX_ENTRIES and drop entries older than MAX_AGE_MS (#166).
async function trimCache(cache) {
  const requests = await cache.keys();
  const now = Date.now();
  // Age-based eviction.
  for (const req of requests) {
    const res = await cache.match(req);
    const dateHeader = res && res.headers.get("date");
    if (dateHeader && now - new Date(dateHeader).getTime() > MAX_AGE_MS) {
      await cache.delete(req);
    }
  }
  // Size-based eviction (oldest-inserted first; keys() preserves insertion order).
  const remaining = await cache.keys();
  if (remaining.length > MAX_ENTRIES) {
    const excess = remaining.length - MAX_ENTRIES;
    for (let i = 0; i < excess; i++) await cache.delete(remaining[i]);
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations: network-first, offline page as fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL))
    );
    return;
  }

  // Never cache RSC/data payloads — pass through to the network.
  if (isRscRequest(request, url)) return;

  // Static assets only: stale-while-revalidate with a bounded cache.
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((res) => {
            if (res.ok) {
              cache.put(request, res.clone()).then(() => trimCache(cache));
            }
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // Everything else: straight to the network, uncached.
});
