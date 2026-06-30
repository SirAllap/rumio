/**
 * Mobile ad monetization, centralised.
 *
 * Ads are shown to free users only — Premium is ad-free, which is itself a
 * reason to upgrade (mirroring how Wikiloc/Komoot monetize). The native module
 * (`react-native-google-mobile-ads`) is loaded lazily and every call is guarded
 * so the app degrades gracefully where the module isn't linked (Expo Go, web,
 * tests) instead of crashing — `getAds()` simply returns null there.
 *
 * Ad unit IDs come from env (`EXPO_PUBLIC_ADMOB_*`) so real inventory can be
 * dropped in for a production build. When unset we fall back to Google's
 * official **test** unit IDs, which are always safe to render and click — the
 * sideloaded preview APK therefore shows live test ads without risking the
 * AdMob account that real IDs would.
 */

type AdsModule = typeof import("react-native-google-mobile-ads");

// Lazily resolved native module (or null when unavailable). Resolved once and
// cached so we don't repeatedly pay the require cost / catch.
let mod: AdsModule | null = null;
let loaded = false;

export function getAds(): AdsModule | null {
  if (loaded) return mod;
  loaded = true;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require("react-native-google-mobile-ads");
  } catch {
    mod = null;
  }
  return mod;
}

/** Banner unit ID: env override → Google test banner. */
export function bannerUnitId(): string {
  const ads = getAds();
  const test = ads?.TestIds?.ADAPTIVE_BANNER ?? "ca-app-pub-3940256099942544/9214589741";
  if (__DEV__) return test;
  return process.env.EXPO_PUBLIC_ADMOB_BANNER_ANDROID || test;
}

/** Interstitial unit ID: env override → Google test interstitial. */
export function interstitialUnitId(): string {
  const ads = getAds();
  const test = ads?.TestIds?.INTERSTITIAL ?? "ca-app-pub-3940256099942544/1033173712";
  if (__DEV__) return test;
  return process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ANDROID || test;
}

let initStarted = false;

/** Initialise the ad SDK once. Safe to call when the module is unavailable. */
export function initAds(): void {
  if (initStarted) return;
  initStarted = true;
  const ads = getAds();
  if (!ads?.default) return;
  ads
    .default()
    .initialize()
    .catch(() => {
      // Initialisation failure must never break app startup — ads just won't
      // show this session.
    });
}
