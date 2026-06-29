# Mobile ↔ Web feature parity

Tracking how close the Expo mobile app (`rumio-mobile`) is to the Next.js web
app (`rumio-web`). Both talk to the same Django API (`rumio-api`), so most gaps
are missing mobile UI rather than missing backend support.

Delivered in **staged PRs**. Phases 1–3 are done; only the smaller deltas below
remain. Each row was re-verified against `rumio-mobile/src/` (June 2026).

---

## ✅ Phase 1 — Quick parity wins (done)

No new native dependencies. Verified with `tsc --noEmit` + `npm test`.

- **Explore advanced filters + sorting** — `src/app/(tabs)/index.tsx`
  - Route type, tags (multi-select), elevation-gain range, minimum rating, and 6
    sort orders, in a collapsible "More filters" section.
  - Sort keys match the API whitelist in `rumio-api/apps/routes/views.py`
    (`_ORDERING`): `recent, oldest, popular, rating, distance, -distance,
    elevation`. Tags are comma-separated (AND semantics).
- **Profile "Completed" logbook tab** — `src/app/(tabs)/profile.tsx`,
  `src/app/user/[username].tsx`, `src/components/ProfileTabs.tsx`
  - Routes / Completed segmented control backed by `getUserCompleted`.
- **Followers / Following lists** — `src/app/connections.tsx`,
  registered in `src/app/_layout.tsx`; counts on profiles are tappable.
  - API helpers `getFollowers` / `getFollowing` in `src/lib/api.ts`.
- **Elevation profile chart** — `src/components/ElevationProfile.tsx`,
  rendered in `src/app/route/[id].tsx` from `RouteDetail.elevation_profile`
  (dependency-free, drawn with plain Views).

---

## ✅ Phase 2 — Photos & avatars (done)

Uses `expo-image-picker`; `apiFetch` passes `FormData` through for multipart
uploads.

- **Route photo gallery + "Add photo"** — `src/components/RoutePhotos.tsx`
  (rendered in `src/app/route/[id].tsx`), `src/lib/photos.ts`.
  - `GET/POST /api/routes/{id}/photos/` via `uploadRoutePhoto` in `src/lib/api.ts`.
- **Photos on trip reports** — `src/components/TripReports.tsx` with
  `uploadCompletionPhoto` (`POST /api/completions/{completionId}/photos/`).
- **Avatar upload** — `src/app/settings.tsx` via `updateAvatar`
  (`PATCH /api/auth/me/` with `FormData`).

---

## ✅ Phase 3 — Larger feature screens (done)

- **Following feed** — dedicated "Feed" tab in `src/app/(tabs)/_layout.tsx`,
  screen `src/app/(tabs)/feed.tsx`, backed by `getFeed` (`GET /api/routes/feed/`).
- **Route edit + delete (owner only)** — `src/app/route/[id]/edit.tsx` with
  `updateRoute` (`PATCH /api/routes/{id}/`) and `deleteRoute`
  (`DELETE /api/routes/{id}/`).
- **Heatmap** — `src/app/heatmap.tsx` (nav entry via `HeaderMapButton`), backed
  by `getHeatmap` (`GET /api/routes/heatmap/`), rendered with `react-native-maps`.
- **Weather on route detail** — `src/components/WeatherWidget.tsx`, rendered in
  `src/app/route/[id].tsx` (Open-Meteo at the route start point).
- **Tags + privacy in create flows** — `src/components/TagPrivacyFields.tsx`,
  used in `src/app/(tabs)/record.tsx` and `src/app/planner.tsx`.

---

## ✅ Also delivered (previously "deferred")

- **On-trail navigation** — `src/app/route/[id]/navigate.tsx` exists and is
  wired up (no longer pending a dev build for the basic flow).

---

## Smaller deltas / nice-to-haves (remaining)

- **Map-based browse on Explore** — *partially done*: `src/app/(tabs)/index.tsx`
  now has a map/list toggle (`mapView`) rendering `src/components/RoutesMap.tsx`
  and a "near me" mode (`near` + `radius_km`). Remaining: full `bbox`-driven
  browse (pan/zoom-to-search) to match the web filters.
- Route photos shown on the route card thumbnail vs. the generated track image.
- Activity-type breakdown visualization on profile stats (`by_activity` is
  already returned by the API).

## Still deferred (needs a custom dev build / extra native modules)

- Background GPS (`expo-task-manager`) so recording continues with the screen
  off.
- Offline maps (MapLibre) with off-route alerts (the in-app `navigate.tsx`
  screen ships, but offline tiles do not).

---

## Notes for implementers

- `rumio-mobile/AGENTS.md` says to read the SDK 56 docs first, but
  `docs.expo.dev` is blocked by the egress policy in the web session (HTTP 403).
  Rely on the versions pinned in `rumio-mobile/package.json`.
- Before wiring a new endpoint, confirm the exact query params / response shape
  in `rumio-api` (e.g. ordering keys, tag encoding, serializer fields).
- Build/install: pushing to the mobile branch triggers the **Mobile APK**
  workflow; download the APK from **Releases → "Preview APK (latest)"**.
