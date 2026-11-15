# Rumio — notes for Claude

Monorepo: `rumio-api` (Django/PostGIS on Render), `rumio-web` (Next.js on
Vercel), `rumio-mobile` (Expo SDK 56 app, APK built by
`.github/workflows/mobile-apk.yml` → release `preview-apk`). The owner tests
the Android APK; replies to them in Spanish.

## Making a GPX for a trail the owner is going to walk

The owner asks for GPX files of trails ("hazme el GPX"). Use
`tools/route-gpx/make_route_gpx.py` (see its README) — it's the recipe behind
the Majaceite GPX they loved:

1. Find the trail's OpenStreetMap route relation (official signposted routes are
   usually there, often operated by the Junta de Andalucía).
2. Run the script with `--start-near` at the usual trailhead/parking end.
3. Check distance/climb against the official sheet and guides, and that the
   ends are the real trailheads (not a road crossing).
4. Send the file, and explain distance, climb, time with breaks (out and back
   if relevant), where to start/park, and any access rules (capacity limits,
   permits).

Network: needs api.openstreetmap.org and api.open-meteo.com (overpass-api.de
optional). If no relation exists, route it with BRouter preferring
`route_foot_lwn` ways.

## App testing without a phone

`RUMIO_WEB_PREVIEW=1` builds a browser preview with native modules stubbed
(`rumio-mobile/scripts/web-stubs`, wired in `metro.config.js`). Point
`EXPO_PUBLIC_API_URL` at a mock API and drive it with Playwright (geolocation
can be simulated). Native-only things (maps, camera, compass, Alert dialogs,
background location) can't be exercised there — say so when reporting.
