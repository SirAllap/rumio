# Rumio mobile (Expo)

The Rumio mobile app — React Native + Expo, consuming the same Django API as the
web. Browse routes, view them on a map, **record a track with GPS** that gets
turned into a GPX and uploaded, and use the social features (like, comment,
follow, save, challenges).

## Stack

- Expo SDK 56 + Expo Router (TypeScript)
- `react-native-maps` for route, recording, heatmap + explore maps
- `expo-location` for GPS tracking, `expo-file-system` (the File/Paths API) to
  build the GPX upload
- `expo-image-picker` for route/trip/avatar photos, `expo-haptics` for tactile
  feedback
- JWT auth against the Rumio API, tokens stored securely with `expo-secure-store`

## Run it (Expo Go)

1. Set the API URL — copy `.env.example` to `.env` and point
   `EXPO_PUBLIC_API_URL` at your deployed API (a physical phone can't reach
   `localhost`; use the hosted URL or your machine's LAN IP).
2. Install and start:
   ```bash
   npm install
   npx expo start
   ```
3. Install **Expo Go** from the Play Store / App Store and scan the QR code.

## Get an installable APK (no computer needed)

Expo Go is great for live development, but if you just want the real app on an
Android phone — to click around, compare it against the web, and use native
features — grab a prebuilt APK from CI. No laptop, Android SDK, or Expo
account required.

The **Mobile APK** GitHub Actions workflow
(`.github/workflows/mobile-apk.yml`) builds a standalone, self-signed release
APK and publishes it two ways:

- **Releases → "Preview APK (latest)" → `rumio-preview.apk`** — a direct
  one-tap download, ideal on a phone.
- The **`rumio-apk`** artifact on the workflow run (a `.zip` with the same APK).

It runs automatically on every push to the mobile app, and you can also trigger
it by hand from **Actions → Mobile APK → Run workflow**, where you can type the
API URL to bake in (defaults to the Render API in `render.yaml`).

To install on Android:

1. Open the APK download link on the phone.
2. When prompted, allow installing apps from this source (Settings → "Install
   unknown apps").
3. Open it and install.

The API URL is fixed at build time via `EXPO_PUBLIC_API_URL`. To point a build
at a different backend, pass it as the workflow input or set an
`EXPO_PUBLIC_API_URL` repository variable. (This is an unsigned-for-Play
preview build for testing — not a Play Store release.)

## Screens

- **Explore** — searchable, filterable, paginated list of routes, with a
  list/map toggle that plots route start points and recenters on your location.
- **Feed** — latest public routes from people you follow.
- **Heatmap** — community heatmap of popular trailheads (opened from Explore).
- **Route detail** — map of the track with waypoint markers + stats; current
  weather at the trailhead; like, comment, save, rate, report conditions, trip
  reports, photo gallery (add your own), GPX/KML export. Owners get an inline
  edit/delete screen.
- **Record** — start/stop GPS recording with live distance, time, pace and
  elevation gain; drop named waypoints mid-route that attach on upload; set tags
  and public/private before uploading. Poor accuracy fixes are filtered out.
  Recordings are **persisted to disk** — if the app is killed, the phone dies, or
  you're offline at the trailhead, the track is restored on next launch and can
  be uploaded when you're back online (a hike is never lost).
- **Planner** — draw a route on the map and save it (with tags + privacy)
  without recording.
- **Challenges** — browse and join community challenges.
- **Saved** — your bookmarked routes.
- **Profile** — your account and routes, profile photo, badges and stats;
  tappable followers / following lists; edit profile, change password.
- **User profile** — another user's routes and followers, with follow / unfollow.
- **Login / Register**.

## Feature parity with the web app

The mobile app tracks the web feature set in staged phases. See
[`docs/MOBILE_PARITY.md`](../docs/MOBILE_PARITY.md) for what's done and what's
left (photos, following feed, route edit/delete, heatmap, weather, …).

## Deferred to a custom dev build (not Expo Go)

- Background GPS (`expo-task-manager`) so recording continues with the screen off.
- Offline maps (MapLibre) and on-trail navigation with off-route alerts.

## Browser preview (developer-only)

For screenshots and quick UI checks without a phone, the app can be exported for
the web with its native-only modules (ads, maps, notifications, secure store)
replaced by empty stubs (`scripts/web-stubs/`, wired in `metro.config.js`). It
only activates with `RUMIO_WEB_PREVIEW=1`; normal builds are unaffected.

```bash
EXPO_PUBLIC_API_URL=https://example.test RUMIO_WEB_PREVIEW=1 \
  npx expo export --platform web --clear --output-dir /tmp/rumio-web
```

It renders on the client (single-page output) so it behaves like the phone, but
it is not a substitute for testing on a device: maps, GPS and the camera are not
exercised.
