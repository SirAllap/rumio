// Whether interactive maps can be shown. react-native-maps on Android needs a
// Google Maps API key in a standalone build; without it, mounting a MapView
// crashes the app. We inline the key as a public env var at build time (also
// injected into the native manifest by app.config.js) and gate every MapView on
// it, so the app stays usable — showing a placeholder — when no key is set.
//
// In Expo Go the bundled Google key makes maps work regardless, so we treat the
// dev environment as map-enabled.
export const MAPS_ENABLED =
  !!process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || __DEV__;
