# Mobile ↔ Web feature parity

Tracking how close the Expo mobile app (`rumio-mobile`) is to the Next.js web
app (`rumio-web`). Both talk to the same Django API (`rumio-api`), so most gaps
are missing mobile UI rather than missing backend support.

Delivered in **staged PRs**. Phase 1 is done; Phases 2–3 remain.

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
  `src/app/user/[username].tsx`, new `src/components/ProfileTabs.tsx`
  - Routes / Completed segmented control backed by `getUserCompleted`.
- **Followers / Following lists** — new `src/app/connections.tsx`,
  registered in `src/app/_layout.tsx`; counts on profiles are now tappable.
  - New API helpers `getFollowers` / `getFollowing` in `src/lib/api.ts`.
- **Elevation profile chart** — new `src/components/ElevationProfile.tsx`,
  rendered in `src/app/route/[id].tsx` from `RouteDetail.elevation_profile`
  (dependency-free, drawn with plain Views).

---

## ⏳ Phase 2 — Photos (remaining)

Adds the `expo-image-picker` native module (verify the SDK 56-compatible
version; the CI APK pipeline rebuilds automatically). `apiFetch` already passes
`FormData` through, so uploads just need the multipart body.

- **Route photo gallery + "Add photo"** on `src/app/route/[id].tsx`
  - Endpoint: `GET/POST /api/routes/{id}/photos/` (any authed user can add;
    `RoutePhotoSerializer` in `rumio-api/apps/routes/`).
  - Add a `photos` field to the `RouteDetail` type (`src/lib/types.ts`) once the
    route serializer's photo shape is confirmed; add `getRoutePhotos` /
    `addRoutePhoto` helpers.
- **Photos on trip reports** — `src/components/TripReports.tsx`
  - Endpoint: `POST /api/completions/{completionId}/photos/`. `Completion.photos`
    already exists in the mobile types; wire an attach-photo flow + render them.
- **Avatar upload** — `src/app/settings.tsx`
  - Extend `updateMe` to accept `FormData` (`PATCH /api/auth/me/`).
  - Replace initials with real avatars where `user.avatar` exists: profiles,
    comments, reviews, trip reports, the followers/following rows.

---

## ⏳ Phase 3 — Larger feature screens (remaining)

- **Following feed / home** — `GET /api/routes/feed/` (auth; returns public
  routes from people you follow). Decide placement: a new "Feed" tab in
  `src/app/(tabs)/_layout.tsx` or a section on a home screen.
- **Route edit + delete (owner only)** — `src/app/route/[id].tsx` + a new edit
  screen.
  - `PATCH /api/routes/{id}/` (title, description, activity_type, is_public) and
    `DELETE /api/routes/{id}/`. Add `updateRoute` / `deleteRoute` helpers.
- **Heatmap** — `GET /api/routes/heatmap/` returns `[lat, lng, weight]` of
  grid-snapped public route starts. Render with `react-native-maps`' `Heatmap`
  overlay (already an installed dependency). New screen + nav entry.
- **Weather on route detail** — mirror web's `WeatherWidget` using Open-Meteo
  (`https://api.open-meteo.com/v1/forecast?...&current_weather=true`, no auth)
  at the route start point.
- **Tags + privacy in create flows** — `src/app/(tabs)/record.tsx`,
  `src/app/planner.tsx`: tag multi-select + public/private toggle on creation.

---

## Smaller deltas / nice-to-haves

- Map-based browse on Explore (web filters by `bbox` / `near` + `radius_km`);
  mobile Explore is list-only.
- Route photos shown on the route card thumbnail vs. the generated track image.
- Activity-type breakdown visualization on profile stats (`by_activity` is
  already returned).

## Already deferred (from `rumio-mobile/README.md`, needs a dev build)

- Background GPS (`expo-task-manager`) so recording continues with the screen
  off.
- Offline maps (MapLibre) + on-trail navigation with off-route alerts.

---

## Notes for implementers

- `rumio-mobile/AGENTS.md` says to read the SDK 56 docs first, but
  `docs.expo.dev` is blocked by the egress policy in the web session (HTTP 403).
  Rely on the versions pinned in `rumio-mobile/package.json`.
- Before wiring a new endpoint, confirm the exact query params / response shape
  in `rumio-api` (e.g. ordering keys, tag encoding, serializer fields).
- Build/install: pushing to the mobile branch triggers the **Mobile APK**
  workflow; download the APK from **Releases → "Preview APK (latest)"**.
