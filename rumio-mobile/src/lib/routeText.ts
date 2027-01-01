import { getLanguage } from "./i18n";

const OSM_ATTRIBUTION_EN = "Imported from OpenStreetMap — © OpenStreetMap contributors (ODbL).";
const OSM_ATTRIBUTION_ES = "Importada de OpenStreetMap — © colaboradores de OpenStreetMap (ODbL).";
// The importer's filler line when OSM has no description: "A hiking route — <title>."
const GENERATED_INTRO = /^A [a-z ]+ route — .*\.$/;

/**
 * Route description as shown in the app. Imported OpenStreetMap routes carry a
 * server-written English filler line (which only repeats the title) and an
 * English attribution; drop the filler and translate the credit for Spanish.
 */
export function displayDescription(text: string | null | undefined): string {
  if (!text) return "";
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !GENERATED_INTRO.test(p));
  const es = getLanguage() === "es";
  return paragraphs
    .map((p) => (es && p === OSM_ATTRIBUTION_EN ? OSM_ATTRIBUTION_ES : p))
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
