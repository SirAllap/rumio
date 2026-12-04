import { describe, expect, it } from "vitest";

import { darkColor, darkStyle, lightness } from "./darkColors";

describe("darkColor", () => {
  it("turns light surfaces dark by role", () => {
    expect(darkColor("backgroundColor", "#fff")).toBe("#211e1b");
    expect(darkColor("backgroundColor", "#FFFFFF")).toBe("#211e1b");
    expect(darkColor("backgroundColor", "#f8e4d9")).toBe("#3a2820");
    expect(darkColor("borderColor", "#e8dfd2")).toBe("#34302b");
  });

  it("turns dark text light and brand-green text readable", () => {
    expect(darkColor("color", "#22201d")).toBe("#f3ece2");
    expect(darkColor("color", "#bf4e2a")).toBe("#e8875f");
  });

  it("keeps white text and brand-green fills unchanged", () => {
    expect(darkColor("color", "#fff")).toBe("#fff");
    expect(darkColor("backgroundColor", "#bf4e2a")).toBe("#bf4e2a");
    expect(darkColor("backgroundColor", "#dc2626")).toBe("#dc2626");
  });

  it("is idempotent on values that are already dark", () => {
    const once = darkColor("backgroundColor", "#fff") as string;
    expect(darkColor("backgroundColor", once)).toBe(once);
    const text = darkColor("color", "#22201d") as string;
    expect(darkColor("color", text)).toBe(text);
  });

  it("handles colours outside the table by lightness", () => {
    const bg = darkColor("backgroundColor", "#f6f1e9") as string;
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
    const input = { container: { backgroundColor: "#fff", padding: 8 }, label: { color: "#22201d" } };
    const out = darkStyle(input);
    expect(out.container.backgroundColor).toBe("#211e1b");
    expect(out.container.padding).toBe(8);
    expect(out.label.color).toBe("#f3ece2");
    expect(input.container.backgroundColor).toBe("#fff");
  });
});
