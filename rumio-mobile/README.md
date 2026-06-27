# Rumio mobile (Expo)

The Rumio mobile app — React Native + Expo, consuming the same Django API as the
web. Browse routes, view them on a map, **record a track with GPS** that gets
turned into a GPX and uploaded, and use the social features (like, comment,
follow, save, challenges).

## Stack

- Expo SDK 56 + Expo Router (TypeScript)
- `react-native-maps` for route + recording maps
- `expo-location` for GPS tracking, `expo-file-system` (the File/Paths API) to
  build the GPX upload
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

## Screens

- **Explore** — searchable, filterable, paginated list of routes from the API.
- **Route detail** — map of the track + stats (distance, elevation, duration,
  difficulty); like, comment (and delete your own), save.
- **Record** — start/stop GPS recording with a live distance readout, then
  upload as a route. GPS fixes with poor accuracy are filtered out.
- **Planner** — draw a route on the map and save it without recording.
- **Challenges** — browse and join community challenges.
- **Saved** — your bookmarked routes.
- **Profile** — your account and routes; edit profile, change password.
- **User profile** — another user's routes, with follow / unfollow.
- **Login / Register**.

## Deferred to a custom dev build (not Expo Go)

- Background GPS (`expo-task-manager`) so recording continues with the screen off.
- Offline maps (MapLibre) and on-trail navigation with off-route alerts.
