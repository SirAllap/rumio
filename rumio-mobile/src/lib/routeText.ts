import { getLanguage } from "./i18n";

const OSM_ATTRIBUTION_EN = "Imported from OpenStreetMap — © OpenStreetMap contributors (ODbL).";
// The importer's filler line when OSM has no description: "A hiking route — <title>."
const GENERATED_INTRO = /^A [a-z ]+ route — .*\.$/;

/** Imported from OpenStreetMap: the credit goes at the foot of the page. */
export function fromOsm(text: string | null | undefined): boolean {
  return !!text?.includes(OSM_ATTRIBUTION_EN);
}

/**
 * Route description as shown in the app, without what the importer adds: an
 * English filler line that only repeats the title, and the credit (see fromOsm).
 */
export function displayDescription(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !GENERATED_INTRO.test(p) && p !== OSM_ATTRIBUTION_EN)
    .join("\n\n");
}

/** "by sirallap", or just "OpenStreetMap" for imported routes (not a person). */
export function authorLine(user: string): string {
  if (user === "openstreetmap") return "OpenStreetMap";
  return getLanguage() === "es" ? `de ${user}` : `by ${user}`;
}

const SMALL = new Set(["de", "del", "la", "las", "los", "el", "y", "a", "al", "en", "por"]);

/** "RÍO MAJACEITE" → "Río Majaceite": imported names that shout. Others untouched. */
export function displayTitle(title: string): string {
  if (!/\p{Lu}{4}/u.test(title) || /\p{Ll}/u.test(title)) return title;
  return title
    .toLocaleLowerCase("es")
    .split(" ")
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.replace(/\p{L}/u, (c) => c.toLocaleUpperCase("es"))))
    .join(" ");
}
