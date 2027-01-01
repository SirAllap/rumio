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

// Raw palette — "Almagra": the red earth of Andalusian whitewashed walls on a
// warm lime-wash cream, with dark ink for headings and the strong bits. Chosen
// to read clearly outdoors and to look nothing like the green trail apps.
// Internal: screens should reference the semantic `colors` below, not these.
const palette = {
  almagra700: "#bf4e2a",
  almagra600: "#d0613a",
  almagra200: "#efc9b5",
  almagra100: "#f8e4d9",
  almagra50: "#fbf1ea",
  red600: "#dc2626",
  amber500: "#f59e0b",
  stone900: "#22201d",
  stone700: "#423c35",
  stone600: "#5f574d",
  stone500: "#746a5e",
  stone400: "#a39787",
  stone300: "#d6caba",
  stone200: "#e8dfd2",
  stone100: "#efe8dd",
  stone50: "#f6f1e9",
  white: "#ffffff",
  thumb: "#eae2d5",
} as const;

const lightColors = {
  primary: palette.almagra700,
  primaryStrong: palette.almagra600,
  primarySurface: palette.almagra100,
  primarySurfaceFaint: palette.almagra50,
  primaryBorder: palette.almagra200,
  danger: palette.red600,
  accent: palette.amber500,
  text: palette.stone900,
  textMuted: palette.stone600,
  textFaint: palette.stone500,
  icon: palette.stone400,
  border: palette.stone200,
  borderStrong: palette.stone300,
  bg: palette.stone50,
  surface: palette.white,
  chipBg: palette.stone100,
  thumb: palette.thumb,
  mapTrack: palette.almagra700,
  waypoint: palette.amber500,
  white: palette.white,
  /** Dark ink: hero cards, the active chip, navigation's instruction card. */
  ink: palette.stone900,
  /** Text/icons on ink. */
  onInk: "#f6f1e9",
  /** Difficulty, like ski runs: blue easy, amber moderate, red hard, black very hard. */
  diffEasy: "#2f6fa3",
  diffModerate: "#c98a06",
  diffHard: "#c4302b",
  diffVeryHard: "#22201d",
} as const;

// Dark equivalents of the semantic tokens, matching src/lib/darkColors.ts (which
// remaps the hard-coded colours of every stylesheet when dark mode is on).
const darkOverrides = {
  ink: "#efe6da",
  onInk: "#22201d",
  diffEasy: "#6aa6d8",
  diffModerate: "#e9b23a",
  diffHard: "#f2766b",
  diffVeryHard: "#f3ece2",
  text: "#f3ece2",
  textMuted: "#c9bdae",
  textFaint: "#a79c8e",
  icon: "#85796c",
  border: "#34302b",
  borderStrong: "#443f38",
  bg: "#171513",
  surface: "#211e1b",
  chipBg: "#2a2622",
  thumb: "#2a2622",
  primarySurface: "#3a2820",
  primarySurfaceFaint: "#2b211c",
  primaryBorder: "#5a3726",
} as const;

/** Brand green for text/icons/tints: lighter in dark mode so it stays readable. */
export function getBrandText(): string {
  return darkFlag.dark ? "#e8875f" : "#bf4e2a";
}

/** Text on the page or on a pale tint: a shade deeper, so small letters stay readable (6:1). */
export function getLinkText(): string {
  return darkFlag.dark ? "#f0a584" : "#8e3a1f";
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
  sm: 10,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

// Set once a display font is bundled (PR2). Until then headings fall back to the
// system font, so this can stay undefined without breaking anything.
export const fonts = {
  display: undefined as string | undefined,
};

type Preset = TextStyle;

export const typography: Record<string, Preset> = {
  h1: { fontSize: 26, fontWeight: "800", letterSpacing: -0.4, color: colors.text },
  h2: { fontSize: 21, fontWeight: "800", letterSpacing: -0.2, color: colors.text },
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
    shadowColor: "#3b2a1a",
    shadowOpacity: 0.07,
    shadowRadius: 10,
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

/** Colour for a route difficulty key (easy / moderate / hard / very_hard). */
export function difficultyColor(d: string | undefined): string {
  switch (d) {
    case "easy":
      return colors.diffEasy;
    case "moderate":
      return colors.diffModerate;
    case "hard":
      return colors.diffHard;
    case "very_hard":
      return colors.diffVeryHard;
    default:
      return colors.textMuted;
  }
}
