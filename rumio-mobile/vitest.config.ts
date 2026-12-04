import { defineConfig } from "vitest/config";

// Times of day (sunrise, "leave at 7:05") are the phone's local time: run the
// tests in the app's home zone whatever the machine's (CI is UTC).
process.env.TZ = "Europe/Madrid";

export default defineConfig({
  define: {
    // `__DEV__` is injected by Metro/Expo at runtime but absent under vitest;
    // define it so modules that branch on it (e.g. lib/config.ts) can load.
    __DEV__: true,
  },
});
