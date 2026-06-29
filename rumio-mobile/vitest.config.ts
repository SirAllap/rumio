import { defineConfig } from "vitest/config";

export default defineConfig({
  define: {
    // `__DEV__` is injected by Metro/Expo at runtime but absent under vitest;
    // define it so modules that branch on it (e.g. lib/config.ts) can load.
    __DEV__: true,
  },
});
