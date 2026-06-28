// Set EXPO_PUBLIC_API_URL (e.g. in a .env file or app config) to your deployed
// Rumio API. A physical phone cannot reach "localhost" — point this at your
// Render/hosted API, or your machine's LAN IP when developing.
const DEFAULT_API_URL = "http://localhost:8000";

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL;

// Public web app base, used to build shareable route links. Override with
// EXPO_PUBLIC_WEB_URL once the web app has its own/custom domain.
export const WEB_URL =
  process.env.EXPO_PUBLIC_WEB_URL ?? "https://rumio-blush.vercel.app";

if (__DEV__ && API_URL === DEFAULT_API_URL) {
  console.warn(
    "[rumio] EXPO_PUBLIC_API_URL is not set; using http://localhost:8000. " +
      "A physical device cannot reach localhost — set it to your machine's " +
      "LAN IP or a hosted API URL."
  );
}
