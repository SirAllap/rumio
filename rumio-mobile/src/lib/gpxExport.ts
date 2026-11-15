/**
 * Builds a rich GPX of a walk to keep or share: your real track (with time and
 * altitude when known), the route's points of interest, the ones you added on
 * the way, and where you took photos.
 */
export interface ExportPoint {
  latitude: number;
  longitude: number;
  ele?: number | null;
  /** Epoch ms. */
  t?: number | null;
}

export interface ExportWaypoint {
  latitude: number;
  longitude: number;
  name: string;
  desc?: string;
  /** GPX <sym>/<type>, e.g. "Water", "Viewpoint", "Danger", "Photo". */
  sym?: string;
  t?: number | null;
  link?: string;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const iso = (t?: number | null) => (t ? new Date(t).toISOString().replace(/\.\d{3}Z$/, "Z") : null);

export function buildRichGpx(opts: {
  name: string;
  desc?: string;
  track: ExportPoint[];
  waypoints: ExportWaypoint[];
  creator?: string;
}): string {
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    `<gpx version="1.1" creator="${esc(opts.creator ?? "Rumio")}" xmlns="http://www.topografix.com/GPX/1/1">`,
  );
  const start = iso(opts.track[0]?.t);
  out.push(
    `  <metadata><name>${esc(opts.name)}</name>` +
      (opts.desc ? `<desc>${esc(opts.desc)}</desc>` : "") +
      (start ? `<time>${start}</time>` : "") +
      "</metadata>",
  );
  for (const w of opts.waypoints) {
    const tt = iso(w.t);
    out.push(
      `  <wpt lat="${w.latitude.toFixed(7)}" lon="${w.longitude.toFixed(7)}">` +
        (tt ? `<time>${tt}</time>` : "") +
        `<name>${esc(w.name)}</name>` +
        (w.desc ? `<desc>${esc(w.desc)}</desc>` : "") +
        (w.link ? `<link href="${esc(w.link)}"/>` : "") +
        (w.sym ? `<sym>${esc(w.sym)}</sym><type>${esc(w.sym)}</type>` : "") +
        "</wpt>",
    );
  }
  out.push(`  <trk><name>${esc(opts.name)}</name><trkseg>`);
  for (const p of opts.track) {
    const tt = iso(p.t);
    out.push(
      `    <trkpt lat="${p.latitude.toFixed(7)}" lon="${p.longitude.toFixed(7)}">` +
        (p.ele != null && Number.isFinite(p.ele) ? `<ele>${p.ele.toFixed(1)}</ele>` : "") +
        (tt ? `<time>${tt}</time>` : "") +
        "</trkpt>",
    );
  }
  out.push("  </trkseg></trk>");
  out.push("</gpx>");
  return out.join("\n") + "\n";
}

/** A file name safe on every OS: "Mi ruta: río/1" → "mi-ruta-rio-1". */
export function safeFileName(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "ruta"
  );
}

/** Kinds of points a hiker can add on the way, with their GPX symbol. */
export const POI_KINDS = [
  { key: "water", sym: "Water", en: "Water", es: "Fuente / agua", icon: "water" },
  { key: "view", sym: "Viewpoint", en: "Viewpoint", es: "Mirador", icon: "eye" },
  { key: "danger", sym: "Danger", en: "Hazard", es: "Peligro", icon: "warning" },
  { key: "junction", sym: "Crossing", en: "Junction", es: "Cruce / desvío", icon: "git-branch" },
  { key: "rest", sym: "Picnic Area", en: "Rest / picnic", es: "Descanso", icon: "cafe" },
  { key: "info", sym: "Information", en: "Note", es: "Nota", icon: "information-circle" },
] as const;
export type PoiKind = (typeof POI_KINDS)[number]["key"];
