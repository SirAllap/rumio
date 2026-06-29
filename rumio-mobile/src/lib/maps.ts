import Constants, { ExecutionEnvironment } from "expo-constants";

// Whether interactive maps can be shown. react-native-maps on Android needs a
// Google Maps API key in a standalone build; without it, mounting a MapView
// crashes the app. We inline the key as a public env var at build time (also
// injected into the native manifest by app.config.js) and gate every MapView on
// it, so the app stays usable — showing a placeholder — when no key is set.
//
// We must NOT gate on `__DEV__`: EAS `development`/`preview` builds are
// standalone APKs where `__DEV__ === true` but no Google key is bundled, so a
// `__DEV__` gate would let MapView mount keyless and crash. Expo Go is the only
// runtime that bundles its own key, so detect that explicitly instead.
const IS_EXPO_GO =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export const MAPS_ENABLED =
  !!process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || IS_EXPO_GO;
