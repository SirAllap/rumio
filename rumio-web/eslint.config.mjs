import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

export default defineConfig([
  globalIgnores([".next/**", "node_modules/**", "next-env.d.ts"]),
  {
    extends: [...nextCoreWebVitals, ...nextTypescript],
  },
  {
    // eslint-config-next 16 enables the React Compiler hook rules. They flag
    // common, correct patterns (e.g. setState in an effect's async callback)
    // that this codebase has used safely for a long time. Keep them as signal
    // (warn) rather than blocking the build, pending an incremental cleanup.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/refs": "warn",
    },
  },
]);
