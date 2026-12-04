/**
 * The route for the dogs: where they can drink, the longest stretch without
 * water, the spots to watch (cattle grids, stiles, cliffs, roads, fords,
 * metal grates, suspension bridges…) and the rules (dog bans, leash zones,
 * protected areas). From OSM (trailPois). Texts name the dogs and say what to do.
 */

import { dogNames, plural, type Dog } from "./dogs";
import { tx } from "./i18n";
import type { HazardKind, StretchKind, TrailInfo, TrailStretch, TrailTerrain } from "./trailPois";

export interface DogWater {
  /** Km of drinking spots (fountains, springs, troughs) along the way. */
  points: number[];
  /** Stretches where a river or stream runs beside the path [fromKm, toKm]. */
  river: [number, number][];
  /** Longest stretch without any water [fromKm, toKm], if worth mentioning (≥ 3 km). */
  longestDry: [number, number] | null;
}

export type SpotKind =
  | HazardKind
  | Exclude<StretchKind, "dogNo" | "dogLeashed" | "river" | "ford">;

export interface DogSpot {
  kind: SpotKind;
  /** Metres from the start. */
  fromM: number;
  toM: number;
  name?: string;
}

/** Kept for the card: the spots in km. */
export interface DogWatch {
  kind: SpotKind;
  fromKm: number;
  toKm: number;
  name?: string;
}

export interface DogRule {
  kind: "dogNo" | "dogLeashed";
  fromKm: number;
  toKm: number;
}

export interface DogSummary {
  water: DogWater;
  watch: DogWatch[];
  spots: DogSpot[];
  rules: DogRule[];
  terrain: TrailTerrain;
  area?: { name: string; national: boolean; dog?: string };
  /** Nothing at all known on this route. */
  empty: boolean;
}

const km = (m: number) => Math.round(m / 100) / 10;

const SPOT_STRETCHES: StretchKind[] = ["metal", "tunnel", "scramble", "cliff", "road", "rail", "suspension", "ladder", "paved", "rocky"];

/** Point hazards and the stretches to watch, in order along the route. */
export function dogSpots(info: TrailInfo): DogSpot[] {
  const out: DogSpot[] = [];
  for (const h of info.hazards ?? []) {
    if (h.offM > 40) continue;
    out.push({ kind: h.kind, fromM: h.alongM, toM: h.alongM });
  }
  for (const s of info.stretches) {
    if (s.kind === "ford") {
      // A ford way and a ford node at the same place are one ford.
      if (!out.some((o) => o.kind === "ford" && Math.abs(o.fromM - s.fromM) < 80)) out.push({ kind: "ford", fromM: s.fromM, toM: s.toM, name: s.name });
    } else if ((SPOT_STRETCHES as string[]).includes(s.kind)) {
      out.push({ kind: s.kind as SpotKind, fromM: s.fromM, toM: s.toM, name: s.name });
    }
  }
  return out.sort((a, b) => a.fromM - b.fromM);
}

/** Dog-relevant view of what's along the route, for a track of `totalKm`. */
export function dogSummary(info: TrailInfo, totalKm: number): DogSummary {
  const close = info.pois.filter((p) => p.kind === "water" && p.offM <= 120);
  const points = [...new Set(close.map((p) => km(p.alongM)))].sort((a, b) => a - b);
  const river = info.stretches
    .filter((s) => s.kind === "river")
    .map((s) => [km(s.fromM), km(s.toM)] as [number, number]);

  // Water coverage: each point covers itself; river stretches cover their span.
  const wet: [number, number][] = [...points.map((k) => [k, k] as [number, number]), ...river].sort((a, b) => a[0] - b[0]);
  let longestDry: [number, number] | null = null;
  let from = 0;
  for (const [a, b] of [...wet, [totalKm, totalKm] as [number, number]]) {
    if (a - from > (longestDry ? longestDry[1] - longestDry[0] : 0)) longestDry = [from, a];
    from = Math.max(from, b);
  }
  if (longestDry && longestDry[1] - longestDry[0] < 3) longestDry = null;
  if (longestDry) longestDry = [Math.round(longestDry[0] * 10) / 10, Math.round(longestDry[1] * 10) / 10];

  const spots = dogSpots(info);
  const watch = spots.map((s) => ({ kind: s.kind, fromKm: km(s.fromM), toKm: km(s.toM), name: s.name }));
  const rules = info.stretches
    .filter((s): s is TrailStretch & { kind: "dogNo" | "dogLeashed" } => s.kind === "dogNo" || s.kind === "dogLeashed")
    .map((s) => ({ kind: s.kind, fromKm: km(s.fromM), toKm: km(s.toM) }));
  const terrain = info.terrain ?? {};
  return {
    water: { points, river, longestDry },
    watch,
    spots,
    rules,
    terrain,
    area: info.area,
    empty:
      !points.length && !river.length && !watch.length && !rules.length && !info.area && !Object.keys(terrain).length,
  };
}

export interface SpotAdvice {
  icon: string;
  title: string;
  todo: string;
  /** Short, for the voice alert ("… in 200 metres: …"). */
  voice: string;
}

/** What each spot means for the dogs and what to do, naming them. */
export function spotAdvice(s: Pick<DogSpot, "kind" | "fromM" | "toM">, dogs: Dog[], count = dogs.length): SpotAdvice {
  const who = dogNames(dogs, count);
  const many = plural(dogs, count);
  const leash = many ? tx("leash them", "átalos") : tx("leash them", "átalo");
  const Leash = many ? tx("Leash them", "Átalos") : tx("Leash them", "Átalo");
  const them = many ? tx("them", "los") : tx("them", "lo");
  switch (s.kind) {
    case "cattleGrid":
      return {
        icon: "🚧",
        title: tx("Cattle grid", "Paso canadiense"),
        todo: tx(
          `Dogs can't cross it: their legs slip between the bars. Carry ${who} or look for the side gate.`,
          `No pueden cruzarlo: las patas se cuelan entre las barras. Coge a ${who} en brazos o busca la puerta lateral.`,
        ),
        voice: tx(`carry ${who} or use the side gate`, `coge a ${who} o busca la puerta lateral`),
      };
    case "stile":
      return {
        icon: "🪜",
        title: tx("Stile", "Paso de cerca con escalones"),
        todo: tx(`You may need to lift ${who} over.`, `Puede que tengas que levantar${them} para pasar.`),
        voice: tx(`you may need to lift ${who}`, `puede que tengas que levantar a ${who}`),
      };
    case "ladder":
      return {
        icon: "🪜",
        title: tx("Iron ladder", "Escalera de hierro"),
        todo: tx(`${who} can't climb it: carry ${them} or find another way.`, `No la pueden subir: tendrás que coger${them} o buscar otro paso.`),
        voice: tx(`dogs can't climb it`, `no la pueden subir`),
      };
    case "ford":
      return {
        icon: "🌊",
        title: tx("Ford", "Vado"),
        todo: tx(
          `Water crossing: ${leash}, and after heavy rain don't cross if it's running strong.`,
          `Cruce de agua: ${leash}, y si ha llovido mucho no cruces si baja con fuerza.`,
        ),
        voice: tx(`${leash} to cross`, `${leash} para cruzar`),
      };
    case "cliff":
      return {
        icon: "⛰️",
        title: tx("Drop beside the path", "Cortado junto al camino"),
        todo: tx(`${Leash} here: a chase or a slip can end in a fall.`, `${Leash} aquí: una carrera o un resbalón puede acabar en caída.`),
        voice: tx(`${leash} here`, `${leash} aquí`),
      };
    case "road": {
      const crossing = s.toM - s.fromM < 80;
      return crossing
        ? {
            icon: "🚗",
            title: tx("Road crossing", "Cruce de carretera"),
            todo: tx(`${Leash} before crossing.`, `${Leash} antes de cruzar.`),
            voice: tx(`${leash} before crossing`, `${leash} antes de cruzar`),
          }
        : {
            icon: "🚗",
            title: tx("Beside a road", "Tramo junto a carretera"),
            todo: tx(`${Leash} and walk on the edge.`, `${Leash} y ve por el borde.`),
            voice: tx(`${leash}, road`, `${leash}, hay carretera`),
          };
    }
    case "rail":
      return {
        icon: "🚆",
        title: tx("Railway", "Vía de tren"),
        todo: tx(`${Leash} to cross.`, `${Leash} para cruzar.`),
        voice: tx(`${leash} to cross`, `${leash} para cruzar`),
      };
    case "suspension":
      return {
        icon: "🌉",
        title: tx("Suspension bridge", "Puente colgante"),
        todo: tx(
          `It sways and can scare them: short leash and slowly; some dogs need carrying.`,
          `Se mueve y puede asustar${them}: correa corta y despacio; a algunos hay que cogerlos.`,
        ),
        voice: tx(`short leash and slowly`, `correa corta y despacio`),
      };
    case "metal":
      return {
        icon: "⚠️",
        title: tx("Metal grate or walkway", "Rejilla o pasarela metálica"),
        todo: tx(
          "It can hurt their pads (and burns in the sun) and scare them; slowly or carry them.",
          "Puede dañarles las almohadillas (y al sol quema) y asustarles; despacio o en brazos.",
        ),
        voice: tx(`slowly, or carry ${who}`, `despacio, o coge a ${who}`),
      };
    case "tunnel":
      return {
        icon: "🔦",
        title: tx("Tunnel", "Túnel"),
        todo: tx(`Dark: take a torch and ${leash}.`, `Oscuro: lleva linterna y ${leash}.`),
        voice: tx(`torch and ${leash}`, `linterna y ${leash}`),
      };
    case "scramble":
      return {
        icon: "🧗",
        title: tx("Scramble", "Tramo con trepada"),
        todo: tx(`You may need to help ${who} up.`, `Puede que tengas que ayudar a ${who}.`),
        voice: tx(`you may need to help ${who}`, `puede que tengas que ayudar a ${who}`),
      };
    case "paved":
      return {
        icon: "🔥",
        title: tx("Tarmac or concrete", "Asfalto u hormigón"),
        todo: tx(
          "In the sun it burns: put your hand on it for 7 seconds; if you can't, it's too hot for their pads.",
          "Al sol quema: pon la mano 7 segundos; si no aguantas, es demasiado para sus almohadillas.",
        ),
        voice: tx("hot ground, check the pads", "suelo caliente, ojo con las almohadillas"),
      };
    case "rocky":
      return {
        icon: "🪨",
        title: tx("Rock or loose stone", "Roca o piedra suelta"),
        todo: tx("It can cut their pads: boots if they wear them, and slowly.", "Puede cortar las almohadillas: botines si los usan, y despacio."),
        voice: tx("rocky ground, slowly", "piedra, despacio"),
      };
  }
}

/** Livestock: the advice changes if a dog reacts to animals. */
export function livestockAdvice(dogs: Dog[], count = dogs.length): string {
  const who = dogNames(dogs, count);
  const reactive = dogs.filter((d) => d.reactive);
  const extra = reactive.length
    ? tx(
        ` ${dogNames(reactive)} reacts to animals: short leash and keep your distance.`,
        ` ${dogNames(reactive)} ${reactive.length > 1 ? "reaccionan" : "reacciona"} a los animales: correa corta y guarda distancia.`,
      )
    : "";
  return tx(
    `Grazing land: there may be cattle, sheep and guard dogs (mastiffs). Keep ${who} on the leash, walk past calmly and don't go near the herd.${extra}`,
    `Zona de pasto: puede haber vacas, ovejas y mastines. Lleva a ${who} atado${plural(dogs, count) ? "s" : ""}, pasa tranquilo y sin acercarte al rebaño.${extra}`,
  );
}

/**
 * A short line for choosing a route: "Buena para perros: agua y sombra",
 * or what to keep in mind. `good` → the 🐾 badge.
 */
export function dogNote(d: DogSummary, ruleNo: boolean): { good: boolean; text: string } {
  if (ruleNo) return { good: false, text: tx("Dogs not allowed", "Prohibido llevar perros") };
  const pluses: string[] = [];
  const minuses: string[] = [];
  if (d.water.points.length || d.water.river.length) pluses.push(tx("water", "agua"));
  if (d.terrain.wood) pluses.push(tx("shade", "sombra"));
  if (d.water.longestDry) minuses.push(tx("long dry stretch", "tramo largo sin agua"));
  const blockers = d.spots.filter((s) => s.kind === "cattleGrid" || s.kind === "ladder");
  if (blockers.length) minuses.push(tx("spots to carry them", "pasos donde cogerlos"));
  if (d.spots.some((s) => s.kind === "cliff")) minuses.push(tx("drops", "cortados"));
  if (d.spots.some((s) => s.kind === "road" || s.kind === "rail")) minuses.push(tx("road crossings", "cruces de carretera"));
  if (d.terrain.pasture) minuses.push(tx("livestock", "ganado"));
  const good = pluses.length >= 1 && !d.water.longestDry && !blockers.length;
  const text = good
    ? tx(`Good for dogs: ${pluses.join(" and ")}`, `Buena para perros: ${pluses.join(" y ")}`) +
      (minuses.length ? tx(`; watch: ${minuses.join(", ")}`, `; ojo: ${minuses.join(", ")}`) : "")
    : minuses.length
    ? tx(`With dogs, watch: ${minuses.join(", ")}`, `Con perros, ojo: ${minuses.join(", ")}`)
    : tx("Little dog info on the map", "El mapa dice poco para perros");
  return { good, text };
}

/**
 * Navigation: the next spot to announce, `aheadM` before it. Each spot is
 * announced once (ids in `said`). Paved stretches only when it's hot.
 */
export function nextDogAlert(
  spots: DogSpot[],
  progressM: number,
  said: Set<string>,
  opts: { aheadM?: number; hot?: boolean } = {},
): { id: string; spot: DogSpot } | null {
  const ahead = opts.aheadM ?? 200;
  for (const s of spots) {
    if (s.kind === "paved" && !opts.hot) continue;
    if (s.kind === "rocky") continue;
    const id = `${s.kind}@${Math.round(s.fromM)}`;
    if (said.has(id)) continue;
    const dist = s.fromM - progressM;
    if (dist <= ahead && s.toM >= progressM - 20) return { id, spot: s };
  }
  return null;
}

/** What the server stores per route for Explore's dog filters (rumio-api core/dogs.py). */
export interface ServerDogInfo {
  water_km: number[];
  river_km: number;
  longest_dry_km: number | null;
  shade: boolean;
  pine: boolean;
  pasture: boolean;
  carry: number;
  cliffs: number;
  roads: number;
  banned: boolean;
  dog_no: boolean;
  area: string | null;
}

/** Condense the route's dog summary to the server's shape (to share it). */
export function serverDogInfo(d: DogSummary, banned: boolean): ServerDogInfo {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const count = (kinds: string[]) => d.spots.filter((s) => kinds.includes(s.kind)).length;
  return {
    water_km: d.water.points.slice(0, 200),
    river_km: r1(d.water.river.reduce((t, [a, b]) => t + (b - a), 0)),
    longest_dry_km: d.water.longestDry ? r1(d.water.longestDry[1] - d.water.longestDry[0]) : null,
    shade: !!(d.terrain.wood || d.terrain.pine),
    pine: !!d.terrain.pine,
    pasture: !!d.terrain.pasture || d.spots.some((s) => s.kind === "cattleGrid"),
    carry: count(["cattleGrid", "stile", "ladder"]),
    cliffs: count(["cliff"]),
    roads: count(["road", "rail"]),
    banned,
    dog_no: d.rules.some((r) => r.kind === "dogNo"),
    area: d.area?.name ?? null,
  };
}
