/**
 * What OpenStreetMap says about a route, drawn on the map for walkers with
 * dogs: water points, spots a dog can't get past (cattle grids, stiles,
 * ladders, fords) and stretches along the track coloured by what they mean
 * (river = water for them; cliffs, roads, railway = leash them; hot asphalt,
 * metal grids, rock = mind the paws). Every item carries the text the map card
 * shows when you tap it.
 */

import type { Dog } from "./dogs";
import { spotAdvice, type SpotKind } from "./dogsOnRoute";
import { cumulativeDistances, type LatLng } from "./gpx";
import { tx } from "./i18n";
import type { StretchKind, TrailInfo } from "./trailPois";

export type MapSpotKind = "water" | "cattleGrid" | "stile" | "ladder" | "ford";
export type Tone = "water" | "danger" | "caution";

export interface MapSpot {
  key: string;
  kind: MapSpotKind;
  lat: number;
  lng: number;
  tone: Tone;
  title: string;
  body: string;
}

export interface MapStretch {
  key: string;
  kind: StretchKind;
  coords: LatLng[];
  tone: Tone;
  title: string;
  body: string;
}

export interface TrailMapLayer {
  spots: MapSpot[];
  stretches: MapStretch[];
}

export const TONE_COLOR: Record<Tone, string> = {
  water: "#2f6fa3",
  danger: "#c4302b",
  caution: "#c98a06",
};

const DANGER: StretchKind[] = ["cliff", "road", "rail", "scramble", "ladder", "suspension", "dogNo"];
const CAUTION: StretchKind[] = ["metal", "paved", "rocky", "tunnel", "dogLeashed"];
const SPOT_LIKE: SpotKind[] = ["cliff", "road", "rail", "scramble", "ladder", "suspension", "metal", "paved", "rocky", "tunnel"];

/** Water further off the path than this isn't "on the route". */
export const WATER_OFF_M = 150;
/** A hazard node counts when it's on the path. */
export const HAZARD_OFF_M = 40;

const km = (m: number) => (m / 1000).toFixed(1).replace(".", ",");

/** The piece of the track between two distances (a short one is widened so it shows). */
export function sliceTrack(track: LatLng[], cum: number[], fromM: number, toM: number, minM = 60): LatLng[] {
  if (track.length < 2) return [];
  let a = Math.min(fromM, toM);
  let b = Math.max(fromM, toM);
  if (b - a < minM) {
    const mid = (a + b) / 2;
    a = mid - minM / 2;
    b = mid + minM / 2;
  }
  const total = cum[cum.length - 1];
  a = Math.max(0, a);
  b = Math.min(total, b);
  const at = (m: number): LatLng => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < m) i++;
    const seg = cum[i] - cum[i - 1] || 1;
    const t = Math.min(1, Math.max(0, (m - cum[i - 1]) / seg));
    const p = track[i - 1];
    const q = track[i];
    return { latitude: p.latitude + (q.latitude - p.latitude) * t, longitude: p.longitude + (q.longitude - p.longitude) * t };
  };
  const out: LatLng[] = [at(a)];
  for (let i = 0; i < track.length; i++) if (cum[i] > a && cum[i] < b) out.push(track[i]);
  out.push(at(b));
  return out;
}

function stretchText(kind: StretchKind, fromM: number, toM: number, name: string | undefined, dogs: Dog[], count: number) {
  const where = toM - fromM >= 100 ? tx(`km ${km(fromM)}–${km(toM)}`, `km ${km(fromM)}–${km(toM)}`) : `km ${km(fromM)}`;
  if ((SPOT_LIKE as string[]).includes(kind)) {
    const a = spotAdvice({ kind: kind as SpotKind, fromM, toM }, dogs, count);
    return { title: `${a.title}${name ? ` · ${name}` : ""}`, body: `${where}. ${a.todo}` };
  }
  switch (kind) {
    case "river":
      return {
        title: name || tx("River or stream beside the path", "Río o arroyo junto al camino"),
        body: tx(
          `${where}. Water to drink and cool off (mind the current after rain).`,
          `${where}. Agua para que beban y se refresquen (ojo con la corriente si ha llovido).`,
        ),
      };
    case "ford": {
      const a = spotAdvice({ kind: "ford", fromM, toM }, dogs, count);
      return { title: a.title, body: `${where}. ${a.todo}` };
    }
    case "dogNo":
      return {
        title: tx("No dogs on this stretch", "Perros prohibidos en este tramo"),
        body: tx(`${where}. The map marks dogs as not allowed here.`, `${where}. El mapa marca que aquí no se permiten perros.`),
      };
    default:
      return {
        title: tx("Dogs on a lead", "Perros atados"),
        body: tx(`${where}. The map marks dogs must be on a lead here.`, `${where}. El mapa marca que aquí deben ir atados.`),
      };
  }
}

/** Everything to draw for the dogs on this route's map. */
export function trailMapLayer(info: TrailInfo | undefined, track: LatLng[], dogs: Dog[] = [], count = dogs.length): TrailMapLayer {
  if (!info || track.length < 2) return { spots: [], stretches: [] };
  const spots: MapSpot[] = [];
  for (const p of info.pois) {
    if (p.kind !== "water" || p.offM > WATER_OFF_M) continue;
    const off = p.offM > 25 ? tx(` · ${p.offM} m off the path`, ` · a ${p.offM} m del camino`) : "";
    spots.push({
      key: `w-${p.lat}-${p.lng}`,
      kind: "water",
      lat: p.lat,
      lng: p.lng,
      tone: "water",
      title: p.name || tx("Water", "Agua"),
      body:
        `km ${km(p.alongM)}${off}. ` +
        (p.potable === false
          ? tx("Not drinking water: fine for them, not for you.", "No es potable: vale para ellos, no para ti.")
          : tx("Fill up and let them drink.", "Para rellenar y que beban.")),
    });
  }
  for (const h of info.hazards ?? []) {
    if (h.offM > HAZARD_OFF_M) continue;
    const a = spotAdvice({ kind: h.kind, fromM: h.alongM, toM: h.alongM }, dogs, count);
    spots.push({
      key: `h-${h.kind}-${h.lat}-${h.lng}`,
      kind: h.kind,
      lat: h.lat,
      lng: h.lng,
      tone: h.kind === "ford" ? "water" : "danger",
      title: a.title,
      body: `km ${km(h.alongM)}. ${a.todo}`,
    });
  }
  const cum = cumulativeDistances(track);
  const stretches: MapStretch[] = [];
  for (const s of info.stretches) {
    const tone: Tone | null =
      s.kind === "river" || s.kind === "ford" ? "water" : DANGER.includes(s.kind) ? "danger" : CAUTION.includes(s.kind) ? "caution" : null;
    if (!tone) continue;
    const coords = sliceTrack(track, cum, s.fromM, s.toM);
    if (coords.length < 2) continue;
    const text = stretchText(s.kind, s.fromM, s.toM, s.name, dogs, count);
    stretches.push({ key: `s-${s.kind}-${s.fromM}-${s.toM}`, kind: s.kind, coords, tone, ...text });
  }
  return { spots, stretches };
}

/** The legend under the map toggle: only the colours this route uses. */
export function legend(layer: TrailMapLayer): { tone: Tone; label: string }[] {
  const tones = new Set<Tone>([...layer.spots.map((s) => s.tone), ...layer.stretches.map((s) => s.tone)]);
  const label: Record<Tone, string> = {
    water: tx("Water", "Agua"),
    danger: tx("Leash them / can't pass", "Atarlos / no pasan"),
    caution: tx("Mind the paws", "Ojo a las patas"),
  };
  return (["water", "danger", "caution"] as Tone[]).filter((t) => tones.has(t)).map((tone) => ({ tone, label: label[tone] }));
}
