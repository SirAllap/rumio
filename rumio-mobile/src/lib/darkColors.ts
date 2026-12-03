/**
 * Light → dark colour mapping, kept pure so it can be unit-tested.
 *
 * Every screen writes its colours into StyleSheet.create at import time (a small
 * fixed palette), so dark mode remaps those values once at startup instead of
 * touching 60-odd files. The mapping is by *role* (background, text, border):
 * the same grey is a surface as a background but readable text as a text colour.
 */

type Role = "bg" | "text" | "border";

const ROLE_BY_PROP: Record<string, Role> = {
  backgroundColor: "bg",
  color: "text",
  borderColor: "border",
  borderTopColor: "border",
  borderBottomColor: "border",
  borderLeftColor: "border",
  borderRightColor: "border",
  textDecorationColor: "text",
};

const BG: Record<string, string> = {
  "#fff": "#121614",
  "#ffffff": "#121614",
  "#f9fafb": "#171c19",
  "#f3f4f6": "#1f2521",
  "#f1f5f0": "#1b221e",
  "#f6faf4": "#1a211d",
  "#f0fdf4": "#14261b",
  "#dcfce7": "#143221",
  "#bbf7d0": "#1f4a30",
  "#fef3c7": "#3a2f10",
  "#fee2e2": "#3b1a1a",
  "#e5e7eb": "#2a322d",
  "#d1d5db": "#394239",
};

const TEXT: Record<string, string> = {
  "#111827": "#ecf1ed",
  "#1f2937": "#e2e8e3",
  "#374151": "#cfd8d1",
  "#4b5563": "#b3beb6",
  "#6b7280": "#98a69c",
  "#9ca3af": "#7b8a7f",
  "#15803d": "#4ade80",
  "#16a34a": "#4ade80",
  "#0e5e2b": "#86efac",
  "#dc2626": "#f87171",
  "#b91c1c": "#fca5a5",
  "#92400e": "#fbbf24",
  "#b45309": "#fbbf24",
  "#d97706": "#fbbf24",
  "#0284c7": "#38bdf8",
};

const BORDER: Record<string, string> = {
  "#e5e7eb": "#2a322d",
  "#d1d5db": "#394239",
  "#bbf7d0": "#1f4a30",
  "#f3f4f6": "#232a25",
  "#fff": "#2a322d",
  "#ffffff": "#2a322d",
  // Brand green borders are fine on a dark surface.
};

function expandHex(hex: string): string {
  const h = hex.toLowerCase();
  return /^#[0-9a-f]{3}$/.test(h) ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h;
}

/** Relative lightness 0..1 of an opaque #rrggbb colour. */
export function lightness(hex: string): number {
  const h = expandHex(hex);
  if (!/^#[0-9a-f]{6}$/.test(h)) return 0.5;
  const r = parseInt(h.slice(1, 3), 16) / 255;
  const g = parseInt(h.slice(3, 5), 16) / 255;
  const b = parseInt(h.slice(5, 7), 16) / 255;
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
}

function toHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.round(Math.max(0, Math.min(1, n)) * 255).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Scale a colour's lightness to `target`, keeping its hue/saturation feel. */
function withLightness(hex: string, target: number): string {
  const h = expandHex(hex);
  const r = parseInt(h.slice(1, 3), 16) / 255;
  const g = parseInt(h.slice(3, 5), 16) / 255;
  const b = parseInt(h.slice(5, 7), 16) / 255;
  const current = (Math.max(r, g, b) + Math.min(r, g, b)) / 2 || 1e-6;
  const k = target / current;
  return toHex(r * k, g * k, b * k);
}

/**
 * Dark equivalent of `value` for a style property, or `value` itself when it is
 * not a colour property, not an opaque hex, or already suitable for dark mode.
 */
export function darkColor(prop: string, value: unknown): unknown {
  const role = ROLE_BY_PROP[prop];
  if (!role || typeof value !== "string" || !value.startsWith("#")) return value;
  const key = expandHex(value);
  const table = role === "bg" ? BG : role === "text" ? TEXT : BORDER;
  if (table[key]) return table[key];
  if (!/^#[0-9a-f]{6}$/.test(key)) return value;

  const l = lightness(key);
  if (role === "text") {
    // Dark text becomes light; light text (e.g. on a green button) stays.
    return l < 0.45 ? withLightness(key, Math.min(0.9, 1 - l * 0.8)) : value;
  }
  // Light backgrounds/borders become dark; mid and dark tones (brand colours) stay.
  return l > 0.7 ? withLightness(key, 0.07 + (1 - l) * 0.4) : value;
}

/** Map every colour in a (possibly nested) style object. Returns a new object. */
export function darkStyle<T>(style: T): T {
  if (!style || typeof style !== "object") return style;
  if (Array.isArray(style)) return style.map(darkStyle) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(style as Record<string, unknown>)) {
    out[k] = v && typeof v === "object" ? darkStyle(v) : darkColor(k, v);
  }
  return out as T;
}
