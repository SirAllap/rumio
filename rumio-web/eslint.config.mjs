import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import jsxA11y from "eslint-plugin-jsx-a11y";

export default defineConfig([
  globalIgnores([".next/**", "node_modules/**", "next-env.d.ts"]),
  {
    extends: [...nextCoreWebVitals, ...nextTypescript],
  },
  // Accessibility: enforce the jsx-a11y recommended ruleset on all JSX. The
  // plugin is already registered by eslint-config-next, which only turns on a
  // subset; here we enable the full recommended set (missing labels, alt text,
  // keyboard handlers, ARIA misuse, etc.).
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: jsxA11y.flatConfigs.recommended.rules,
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
