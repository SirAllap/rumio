// Set EXPO_PUBLIC_API_URL (e.g. in a .env file or app config) to your deployed
// Rumio API. A physical phone cannot reach "localhost" — point this at your
// Render/hosted API, or your machine's LAN IP when developing.
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000";
