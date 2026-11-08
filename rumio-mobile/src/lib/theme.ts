import type { TextStyle, ViewStyle } from "react-native";

import { darkFlag } from "./darkFlag";

/**
 * Design tokens — the single source of truth for the app's look. Screens import
 * the semantic `colors`, plus `spacing`/`radius`/`typography`/`shadows`, instead
 * of hardcoding hex values and magic numbers.
 *
 * These are plain frozen objects (no React context) so they can be used from
 * module-scope `StyleSheet.create`, which is how every screen is written today.
 * The structure intentionally leaves room to later split `colors` into
 * `colors.light` / `colors.dark` without renaming any semantic key.
 */

// Raw palette — the exact values already in use across the app. Internal: screens
// should reference the semantic `colors` below, not these.
const palette = {
  green700: "#15803d",
  green600: "#16a34a",
  green200: "#bbf7d0",
  green100: "#dcfce7",
  green50: "#f0fdf4",
  red600: "#dc2626",
  amber500: "#f59e0b",
  gray900: "#111827",
  gray700: "#374151",
  gray600: "#4b5563",
  gray500: "#6b7280",
  gray400: "#9ca3af",
  gray300: "#d1d5db",
  gray200: "#e5e7eb",
  gray100: "#f3f4f6",
  gray50: "#f9fafb",
  white: "#ffffff",
  thumb: "#f1f5f0",
} as const;

const lightColors = {
  primary: palette.green700,
  primaryStrong: palette.green600,
  primarySurface: palette.green100,
  primarySurfaceFaint: palette.green50,
  primaryBorder: palette.green200,
  danger: palette.red600,
  accent: palette.amber500,
  text: palette.gray900,
  textMuted: palette.gray600,
  textFaint: palette.gray500,
  icon: palette.gray400,
  border: palette.gray200,
  borderStrong: palette.gray300,
  bg: palette.gray50,
  surface: palette.white,
  chipBg: palette.gray100,
  thumb: palette.thumb,
  mapTrack: palette.green700,
  waypoint: palette.amber500,
  white: palette.white,
} as const;

// Dark equivalents of the semantic tokens, matching src/lib/darkColors.ts (which
// remaps the hard-coded colours of every stylesheet when dark mode is on).
const darkOverrides = {
  text: "#ecf1ed",
  textMuted: "#b3beb6",
  textFaint: "#98a69c",
  icon: "#7b8a7f",
  border: "#2a322d",
  borderStrong: "#394239",
  bg: "#171c19",
  surface: "#121614",
  chipBg: "#1f2521",
  thumb: "#1b221e",
  primarySurface: "#143221",
  primarySurfaceFaint: "#14261b",
  primaryBorder: "#1f4a30",
} as const;

/** Brand green for text/icons/tints: lighter in dark mode so it stays readable. */
export function getBrandText(): string {
  return darkFlag.dark ? "#4ade80" : "#15803d";
}

/**
 * Semantic colours for the active theme. Each key is a getter, so reading
 * `colors.text` at render time follows the current theme. While modules are
 * still loading (`darkFlag.ready` false) it returns the light originals: styles
 * created then are remapped for dark by the StyleSheet layer (lib/darkMode.ts).
 */
export const colors = {} as { readonly [K in keyof typeof lightColors]: string };
for (const key of Object.keys(lightColors) as (keyof typeof lightColors)[]) {
  Object.defineProperty(colors, key, {
    enumerable: true,
    get: () =>
      darkFlag.dark && darkFlag.ready && key in darkOverrides
        ? darkOverrides[key as keyof typeof darkOverrides]
        : lightColors[key],
  });
}

export const spacing = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  xxl: 24,
} as const;

export const radius = {
  sm: 8,
  md: 10,
  lg: 12,
  xl: 14,
  pill: 999,
} as const;

// Set once a display font is bundled (PR2). Until then headings fall back to the
// system font, so this can stay undefined without breaking anything.
export const fonts = {
  display: undefined as string | undefined,
};

type Preset = TextStyle;

export const typography: Record<string, Preset> = {
  h1: { fontSize: 22, fontWeight: "800", color: colors.text },
  h2: { fontSize: 20, fontWeight: "800", color: colors.text },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  cardTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  body: { fontSize: 15, color: colors.text },
  bodySm: { fontSize: 14, color: colors.text, lineHeight: 20 },
  caption: { fontSize: 13, color: colors.textMuted },
  captionSm: { fontSize: 12, color: colors.textFaint },
  label: { fontSize: 13, fontWeight: "700", color: colors.text },
  metricValue: { fontSize: 19, fontWeight: "800", color: colors.text },
};

export const shadows: Record<"none" | "card", ViewStyle> = {
  none: {},
  card: {
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
};

export const theme = Object.freeze({
  colors,
  spacing,
  radius,
  typography,
  shadows,
  fonts,
});

export type Theme = typeof theme;
