// Set EXPO_PUBLIC_API_URL (e.g. in a .env file or app config) to your deployed
// Rumio API. A physical phone cannot reach "localhost" — point this at your
// Render/hosted API, or your machine's LAN IP when developing.
//
// EXPO_PUBLIC_* vars are inlined at build time. A cleartext localhost default
// is only acceptable in dev: shipping it in a release build would send bearer
// tokens over plaintext HTTP to a host the device can't reach. In non-dev
// builds we therefore hard-fail when the var is missing or not https://.
const DEFAULT_API_URL = "http://localhost:8000";

function resolveApiUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;

  if (!configured) {
    if (__DEV__) {
      console.warn(
        "[rumio] EXPO_PUBLIC_API_URL is not set; using http://localhost:8000. " +
          "A physical device cannot reach localhost — set it to your machine's " +
          "LAN IP or a hosted API URL."
      );
      return DEFAULT_API_URL;
    }
    throw new Error(
      "[rumio] EXPO_PUBLIC_API_URL must be set in production builds. " +
        "Refusing to fall back to the cleartext localhost default."
    );
  }

  // Outside dev, only allow https:// — never transmit credentials in cleartext.
  if (!__DEV__ && !configured.startsWith("https://")) {
    throw new Error(
      `[rumio] EXPO_PUBLIC_API_URL must use https:// in production builds (got "${configured}").`
    );
  }

  return configured;
}

export const API_URL = resolveApiUrl();

// Public web app base, used to build shareable route links. Override with
// EXPO_PUBLIC_WEB_URL once the web app has its own/custom domain.
export const WEB_URL =
  process.env.EXPO_PUBLIC_WEB_URL ?? "https://rumio-blush.vercel.app";
