import { describe, expect, it } from "vitest";

import { colors, radius, spacing, typography } from "./theme";

describe("theme colors", () => {
  it("every semantic color is a hex value", () => {
    for (const [key, value] of Object.entries(colors)) {
      expect(value, key).toMatch(/^#[0-9a-fA-F]{3,8}$/);
    }
  });
});

describe("theme scales", () => {
  it("spacing increases monotonically", () => {
    const vals = [spacing.xs, spacing.sm, spacing.md, spacing.lg, spacing.xl, spacing.xxl];
    for (let i = 1; i < vals.length; i++) {
      expect(vals[i]).toBeGreaterThan(vals[i - 1]);
    }
  });

  it("radius has a full pill value", () => {
    expect(radius.pill).toBeGreaterThanOrEqual(999);
    expect(radius.sm).toBeLessThan(radius.lg);
  });
});

describe("typography presets", () => {
  it("each preset defines a fontSize", () => {
    for (const [name, preset] of Object.entries(typography)) {
      expect(typeof preset.fontSize, name).toBe("number");
    }
  });
});
