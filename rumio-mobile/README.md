# Rumio mobile (Expo)

The Rumio mobile app (FASE 3) — React Native + Expo, consuming the same Django
API as the web. Browse routes, view them on a map, and **record a track with
GPS** that gets turned into a GPX and uploaded.

## Stack

- Expo SDK 56 + Expo Router (TypeScript)
- `react-native-maps` for route + recording maps
- `expo-location` for GPS tracking, `expo-file-system` to build the GPX upload
- JWT auth against the Rumio API, tokens persisted with AsyncStorage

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

- **Explore** — searchable list of routes from the API.
- **Route detail** — map of the track + stats (distance, elevation, duration, difficulty).
- **Record** — start/stop GPS recording, live distance, then upload as a route.
- **Profile** — your account and your routes; login / register.

## Deferred to a custom dev build (not Expo Go)

- Background GPS (`expo-task-manager`) so recording continues with the screen off.
- Offline maps (MapLibre) and on-trail navigation with off-route alerts.
