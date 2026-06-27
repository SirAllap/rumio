import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest doesn't auto-run RTL cleanup; unmount between tests so repeated
// renders don't leak into one another.
afterEach(() => cleanup());
