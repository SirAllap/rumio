// Injects the Google Maps Android API key into the native config at build time.
//
// react-native-maps uses Google Maps on Android, which REQUIRES an API key in a
// standalone build (Expo Go bundles its own key, which is why maps work there
// but a sideloaded APK without a key crashes when a MapView mounts). Provide the
// key as the EXPO_PUBLIC_GOOGLE_MAPS_API_KEY env var (e.g. a CI secret) — it's
// also read from JS (see src/lib/maps.ts) so map screens degrade gracefully when
// it's absent instead of crashing.
//
// The base config still lives in app.json; this only layers the key on top.
export default ({ config }) => {
  const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || "";
  if (apiKey) {
    config.android = config.android || {};
    config.android.config = {
      ...(config.android.config || {}),
      googleMaps: { apiKey },
    };
  }
  // Developer-only browser preview (see metro.config.js): render on the client
  // like a phone does, instead of pre-rendering static HTML on the server.
  if (process.env.RUMIO_WEB_PREVIEW === "1") {
    config.web = { ...(config.web || {}), output: "single" };
  }
  return config;
};
