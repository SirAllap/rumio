import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  // JSX runtime is inherited from tsconfig.json ("jsx": "react-jsx"), so test
  // files don't need to import React.
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    // Default to node; component tests opt into jsdom with a per-file
    // `// @vitest-environment jsdom` docblock (vitest 4 removed
    // environmentMatchGlobs) so pure-logic tests stay fast.
    environment: "node",
    setupFiles: ["./src/test/setup.ts"],
  },
});
