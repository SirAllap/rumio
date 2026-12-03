import { describe, expect, it } from "vitest";

import { darkColor, darkStyle, lightness } from "./darkColors";

describe("darkColor", () => {
  it("turns light surfaces dark by role", () => {
    expect(darkColor("backgroundColor", "#fff")).toBe("#121614");
    expect(darkColor("backgroundColor", "#FFFFFF")).toBe("#121614");
    expect(darkColor("backgroundColor", "#dcfce7")).toBe("#143221");
    expect(darkColor("borderColor", "#e5e7eb")).toBe("#2a322d");
  });

  it("turns dark text light and brand-green text readable", () => {
    expect(darkColor("color", "#111827")).toBe("#ecf1ed");
    expect(darkColor("color", "#15803d")).toBe("#4ade80");
  });

  it("keeps white text and brand-green fills unchanged", () => {
    expect(darkColor("color", "#fff")).toBe("#fff");
    expect(darkColor("backgroundColor", "#15803d")).toBe("#15803d");
    expect(darkColor("backgroundColor", "#dc2626")).toBe("#dc2626");
  });

  it("is idempotent on values that are already dark", () => {
    const once = darkColor("backgroundColor", "#fff") as string;
    expect(darkColor("backgroundColor", once)).toBe(once);
    const text = darkColor("color", "#111827") as string;
    expect(darkColor("color", text)).toBe(text);
  });

  it("handles colours outside the table by lightness", () => {
    const bg = darkColor("backgroundColor", "#fafaf5") as string;
    expect(lightness(bg)).toBeLessThan(0.25);
    const text = darkColor("color", "#222222") as string;
    expect(lightness(text)).toBeGreaterThan(0.6);
  });

  it("ignores non-colour props, rgba and named colours", () => {
    expect(darkColor("width", "#fff")).toBe("#fff");
    expect(darkColor("backgroundColor", "rgba(0,0,0,0.5)")).toBe("rgba(0,0,0,0.5)");
    expect(darkColor("backgroundColor", "transparent")).toBe("transparent");
    expect(darkColor("opacity", 0.5)).toBe(0.5);
  });
});

describe("darkStyle", () => {
  it("maps nested style objects without mutating the input", () => {
    const input = { container: { backgroundColor: "#fff", padding: 8 }, label: { color: "#111827" } };
    const out = darkStyle(input);
    expect(out.container.backgroundColor).toBe("#121614");
    expect(out.container.padding).toBe(8);
    expect(out.label.color).toBe("#ecf1ed");
    expect(input.container.backgroundColor).toBe("#fff");
  });
});
