/**
 * Looking after the dogs on a trail: heat by the hour (adjusted for each dog),
 * hot ground, how much water to carry, the season's risks, protected-area
 * rules, first aid and the check after the walk. Pure functions; texts are
 * calm and practical, say what to do and where the data comes from, and never
 * claim "no danger" — only what we know.
 *
 * Sources for the numbers: veterinary guidance on canine heatstroke (risk from
 * ~20 °C for sensitive dogs, serious from 25–28 °C with sun and humidity), the
 * hot-asphalt rule (25 °C air ≈ 52 °C tarmac in full sun; 7-second hand test),
 * water needs (50–60 ml/kg/day at rest, far more walking in heat).
 */

import { dogNames, plural, DEFAULT_WEIGHT_KG, type Dog } from "./dogs";
import { tx } from "./i18n";
import type { HourlyPoint } from "./weather";

// ---------------------------------------------------------------------------
// Heat
// ---------------------------------------------------------------------------

export type HeatLevel = "ok" | "attention" | "caution" | "high" | "stop";
export const HEAT_ORDER: HeatLevel[] = ["ok", "attention", "caution", "high", "stop"];
export const heatRank = (l: HeatLevel) => HEAT_ORDER.indexOf(l);

export interface Sensitivity {
  /** Degrees to add to the air temperature for this dog (0 = a fit adult). */
  deg: number;
  why: string[];
}

/** How much earlier the heat hits this dog, and why. */
export function heatSensitivity(d: Dog): Sensitivity {
  const f: [number, string][] = [];
  if (d.brachy) f.push([4, tx("short muzzle", "hocico chato")]);
  if (d.breathing) f.push([4, tx("breathing problems", "problemas respiratorios")]);
  if (d.heart) f.push([4, tx("heart problems", "problemas de corazón")]);
  if (d.age === "senior") f.push([3, tx("older dog", "es mayor")]);
  if ((d.weightKg ?? 0) >= 40) f.push([3, tx("big dog", "perro grande")]);
  if (d.coat === "double") f.push([3, tx("dense double coat", "pelo denso de doble capa")]);
  if (d.overweight) f.push([3, tx("overweight", "sobrepeso")]);
  if (d.coat === "long") f.push([2, tx("long coat", "pelo largo")]);
  if (d.age === "puppy") f.push([2, tx("puppy", "cachorro")]);
  if (!f.length) return { deg: 0, why: [] };
  const deg = Math.min(5, Math.max(...f.map(([n]) => n)) + (f.length >= 2 ? 1 : 0));
  return { deg, why: f.map(([, w]) => w) };
}

/** The group goes at the pace of the most sensitive dog. */
export function groupSensitivity(dogs: Dog[]): Sensitivity & { who?: Dog } {
  let best: Sensitivity & { who?: Dog } = { deg: 0, why: [] };
  for (const d of dogs) {
    const s = heatSensitivity(d);
    if (s.deg > best.deg) best = { ...s, who: d };
  }
  return best;
}

export interface HeatInput {
  temperature: number;
  humidity?: number;
  isDay?: boolean;
  cloudCover?: number;
}

/**
 * "Dog temperature": the air plus what makes it worse for them — humidity
 * over 70 % (they cool by panting), full sun on an exposed path, their
 * sensitivity. `shade` 0–1 is how much of the route is under trees.
 */
export function dogFeels(h: HeatInput, sensDeg: number, shade = 0): number {
  let t = h.temperature + sensDeg;
  if ((h.humidity ?? 0) > 70) t += 2;
  const sunny = h.isDay !== false && (h.cloudCover ?? 30) < 40;
  if (sunny && shade < 0.5) t += 1;
  return Math.round(t * 10) / 10;
}

export function heatLevel(feels: number, sensitive: boolean): HeatLevel {
  if (feels >= 32) return "stop";
  if (feels >= 28) return "high";
  if (feels >= 24) return "caution";
  if (feels >= 20 && sensitive) return "attention";
  return "ok";
}

export interface HourHeat {
  time: string;
  feels: number;
  level: HeatLevel;
}

export function hourlyDogHeat(hours: HourlyPoint[], dogs: Dog[], shade = 0): HourHeat[] {
  const s = groupSensitivity(dogs);
  return hours.map((h) => {
    const feels = dogFeels(h, s.deg, shade);
    return { time: h.time, feels, level: heatLevel(feels, s.deg > 0) };
  });
}

/** The worst level over a walking window (hours already cut to it). */
export function worstLevel(hh: HourHeat[]): HeatLevel {
  return hh.reduce<HeatLevel>((w, h) => (heatRank(h.level) > heatRank(w) ? h.level : w), "ok");
}

export function heatAdvice(level: HeatLevel, dogs: Dog[]): { title: string; todo: string } {
  const who = dogNames(dogs);
  const many = plural(dogs);
  switch (level) {
    case "stop":
      return {
        title: tx(`Too hot for ${who}`, `Demasiado calor para ${who}`),
        todo: tx(
          "Better not take them today, or only a short walk at first light by water and shade.",
          `Mejor no ${many ? "llevarlos" : "llevarlo"} hoy, o solo un paseo corto al amanecer con sombra y agua.`,
        ),
      };
    case "high":
      return {
        title: tx(`High heat risk for ${who}`, `Riesgo alto de calor para ${who}`),
        todo: tx(
          "Only at first light, a short route with shade and water; turn back if they pant hard or lag behind.",
          `Solo a primera hora, ruta corta con sombra y agua; da la vuelta si ${many ? "jadean mucho o se quedan" : "jadea mucho o se queda"} atrás.`,
        ),
      };
    case "caution":
      return {
        title: tx(`Warm for ${who}`, `Calor para ${who}`),
        todo: tx(
          "Shade breaks, water every 15–20 min and better start early.",
          "Paradas a la sombra, agua cada 15–20 min y mejor salir pronto.",
        ),
      };
    case "attention":
      return {
        title: tx(`Keep an eye on ${who}`, `Atención con ${who}`),
        todo: tx(
          "Mild for most dogs, but not for them: watch panting and rest in the shade.",
          `Suave para la mayoría, pero no tanto para ${many ? "ellos" : "él"}: vigila el jadeo y descansa a la sombra.`,
        ),
      };
    default:
      return {
        title: tx(`Good temperature for ${who}`, `Buena temperatura para ${who}`),
        todo: tx("Still carry water for them.", `Aun así, lleva agua para ${many ? "ellos" : "él"}.`),
      };
  }
}

const hourOf = (iso: string) => Number(/T(\d{2})/.exec(iso)?.[1] ?? NaN);

/**
 * The best hour to start for the dogs (same day, from 6:00, daylight start):
 * the one whose worst hour over `durationMin` is mildest; the earliest wins a
 * tie only when it's warm (otherwise the later, more comfortable one).
 */
export function bestDogStart(
  hours: HourlyPoint[],
  dogs: Dog[],
  date: string,
  durationMin: number,
  shade = 0,
): { time: string; level: HeatLevel } | null {
  const day = hourlyDogHeat(
    hours.filter((h) => h.time.startsWith(date)),
    dogs,
    shade,
  );
  const span = Math.max(1, Math.ceil(durationMin / 60));
  let best: { time: string; level: HeatLevel; feels: number } | null = null;
  for (let i = 0; i + span <= day.length; i++) {
    const hr = hourOf(day[i].time);
    // From 6:00, and back by 21:00 (no walking them home in the dark).
    if (hr < 6 || hr + durationMin / 60 > 21) continue;
    const src = hours.find((h) => h.time === day[i].time);
    if (src && src.isDay === false && hr < 8) continue;
    const win = day.slice(i, i + span + 1);
    const level = worstLevel(win);
    const feels = Math.max(...win.map((w) => w.feels));
    if (!best || heatRank(level) < heatRank(best.level) || (heatRank(level) === heatRank(best.level) && feels < best.feels - 0.5)) {
      best = { time: day[i].time, level, feels };
    }
  }
  return best ? { time: best.time, level: best.level } : null;
}

// ---------------------------------------------------------------------------
// Hot ground
// ---------------------------------------------------------------------------

/** Rough sunshine on the ground when the forecast has none (old cache). */
function radiationOf(h: HourlyPoint): number {
  if (h.radiation != null) return h.radiation;
  if (!h.isDay) return 0;
  const hr = hourOf(h.time);
  const bell = Math.max(0, Math.cos(((hr - 14) / 7) * (Math.PI / 2)));
  return 900 * bell * (1 - 0.75 * ((h.cloudCover ?? 30) / 100));
}

/** Estimated surface temperatures in the sun (°C). */
export function groundTemps(h: HourlyPoint): { tarmac: number; rock: number } {
  const r = radiationOf(h);
  return {
    tarmac: Math.round(h.temperature + 0.029 * r),
    rock: Math.round(h.temperature + 0.022 * r),
  };
}

/** Hours when tarmac or rock in the sun can burn their pads (≥ 45 °C). */
export function hotGround(hours: HourlyPoint[], date: string): { from: string; to: string; max: number } | null {
  let from: string | null = null;
  let to: string | null = null;
  let max = 0;
  for (const h of hours) {
    if (!h.time.startsWith(date)) continue;
    const g = groundTemps(h);
    if (g.tarmac >= 45) {
      from = from ?? h.time;
      to = h.time;
      max = Math.max(max, g.tarmac);
    }
  }
  if (!from || !to) return null;
  const end = `${String(hourOf(to) + 1).padStart(2, "0")}:00`;
  return { from: from.slice(11, 16), to: end, max };
}

// ---------------------------------------------------------------------------
// Water
// ---------------------------------------------------------------------------

/** ml per kg per hour walking, by the warmest air temperature. */
function mlPerKgH(tempMax: number): number {
  if (tempMax >= 28) return 25;
  if (tempMax >= 22) return 18;
  if (tempMax >= 15) return 12;
  return 8;
}

export interface WaterPlan {
  perDog: { name: string; litres: number; assumedWeight: boolean }[];
  total: number;
  /** Some weight was unknown: say we assumed a medium dog. */
  assumed: boolean;
}

const roundHalf = (l: number) => Math.max(0.5, Math.ceil(l * 2) / 2);

/**
 * Water to carry for the dogs: weight × hours × heat, capped at ~1 L/h per
 * dog, plus 25 % margin, rounded up to half litres.
 */
export function waterFor(dogs: Dog[], hours: number, tempMax: number): WaterPlan {
  const rate = mlPerKgH(tempMax);
  const perDog = dogs.map((d, i) => {
    const kg = d.weightKg ?? DEFAULT_WEIGHT_KG;
    const ml = Math.min(1000, kg * rate) * Math.max(0.5, hours) * 1.25;
    return {
      name: d.name.trim() || tx(`Dog ${i + 1}`, `Perro ${i + 1}`),
      litres: roundHalf(ml / 1000),
      assumedWeight: d.weightKg == null,
    };
  });
  const total = roundHalf(perDog.reduce((n, d) => n + d.litres, 0));
  return { perDog, total, assumed: perDog.some((d) => d.assumedWeight) };
}

export const litres = (l: number) => `${String(l).replace(".", tx(".", ","))} L`;

export function waterText(w: WaterPlan, dogs: Dog[]): string {
  if (!w.perDog.length) return "";
  const who = dogNames(dogs);
  const each =
    w.perDog.length > 1 ? ` (${w.perDog.map((d) => `${d.name} ${litres(d.litres)}`).join(", ")})` : "";
  const forWho = tx(`for ${who}`, `para ${who}`);
  const ass = w.assumed ? tx(" — counting 20 kg where you haven't set the weight", " — contando 20 kg donde no has puesto el peso") : "";
  return tx(
    `About ${litres(w.total)} of water ${forWho}${each}, with some margin${ass}. And a bowl.`,
    `Unos ${litres(w.total)} de agua ${forWho}${each}, con margen${ass}. Y un cuenco.`,
  );
}

// ---------------------------------------------------------------------------
// The season
// ---------------------------------------------------------------------------

export interface Terrain {
  pine?: boolean;
  wood?: boolean;
  grass?: boolean;
  pasture?: boolean;
  rocky?: boolean;
  stillWater?: boolean;
  /** Highest point, m. */
  maxEleM?: number;
}

export type SeasonId =
  | "processionary"
  | "foxtails"
  | "ticks"
  | "sandflies"
  | "vipers"
  | "hunting"
  | "algae"
  | "snow";

export interface SeasonRisk {
  id: SeasonId;
  level: "info" | "warn";
  title: string;
  /** Why it shows: the season, and the kind of place if we know it. */
  why: string;
  todo: string;
}

const inMonths = (m: number, from: number, to: number) => (from <= to ? m >= from && m <= to : m >= from || m <= to);

/**
 * What's in season for the dogs on `date`, given what the map says about the
 * route. Always "it's the season and this kind of place", never "it's here".
 */
export function seasonRisks(date: Date, terrain: Terrain = {}, opts: { endHour?: number } = {}): SeasonRisk[] {
  const m = date.getMonth() + 1;
  const out: SeasonRisk[] = [];
  const known = Object.keys(terrain).length > 0;
  if (inMonths(m, 12, 5) && (terrain.pine || !known)) {
    out.push({
      id: "processionary",
      level: m >= 2 && m <= 5 ? "warn" : "info",
      title: tx("Pine processionary caterpillars", "Procesionaria del pino"),
      why: terrain.pine
        ? tx("It's the season and the route goes through pine woods.", "Es temporada y la ruta pasa por pinar.")
        : tx("It's the season; watch out if there are pines.", "Es temporada; ojo si hay pinos."),
      todo: tx(
        "Don't let them sniff caterpillar lines or nests. If they touch one: rinse the mouth with lots of water WITHOUT rubbing, don't let them lick, and to the vet straight away.",
        "Que no huelan las filas de orugas ni los bolsones. Si tocan una: lava la boca con mucha agua SIN frotar, que no se lama, y al veterinario ya.",
      ),
    });
  }
  if (inMonths(m, 5, 8) && (terrain.grass || terrain.pasture || !known)) {
    out.push({
      id: "foxtails",
      level: "warn",
      title: tx("Grass awns (foxtails)", "Espigas"),
      why: terrain.grass || terrain.pasture
        ? tx("Dry grass season and there's grassland on the way.", "Temporada de hierba seca y hay pasto en el camino.")
        : tx("Dry grass season.", "Temporada de hierba seca."),
      todo: tx(
        "Keep them out of tall dry grass; afterwards check ears, eyes, between the toes and the nose.",
        "Evita la hierba alta y seca; al acabar revisa orejas, ojos, entre los dedos y la trufa.",
      ),
    });
  }
  if (inMonths(m, 3, 10)) {
    out.push({
      id: "ticks",
      level: "info",
      title: tx("Ticks", "Garrapatas"),
      why: tx("It's their season.", "Es su temporada."),
      todo: tx(
        "Keep their antiparasitic up to date and check them at the end; pull ticks out with tweezers, close to the skin.",
        "Antiparasitario al día y revísalos al terminar; quítalas con pinzas, pegadas a la piel.",
      ),
    });
  }
  if (inMonths(m, 5, 10)) {
    const late = opts.endHour != null && opts.endHour >= 19;
    out.push({
      id: "sandflies",
      level: late ? "warn" : "info",
      title: tx("Sandflies (leishmaniasis)", "Mosquito de la leishmaniosis"),
      why: tx(
        "Warm months; active at dusk and at night, common across Spain.",
        "Meses cálidos; pica al anochecer y de noche, frecuente en casi toda España.",
      ),
      todo: late
        ? tx(
            "You'd finish at dusk: better finish earlier, and use the collar or spot-on your vet recommends.",
            "Terminarías al anochecer: mejor acabar antes, y con el collar o pipeta que te indique tu veterinario.",
          )
        : tx("Use the collar or spot-on your vet recommends.", "Collar o pipeta según tu veterinario."),
    });
  }
  if (inMonths(m, 3, 10) && (terrain.rocky || !known)) {
    out.push({
      id: "vipers",
      level: "info",
      title: tx("Vipers", "Víboras"),
      why: terrain.rocky
        ? tx("Their active months and there's rocky ground.", "Son sus meses activos y hay zonas de roca.")
        : tx("Their active months, in rocky sunny spots.", "Son sus meses activos, en pedreras al sol."),
      todo: tx(
        "Keep them close among rocks. If bitten: keep them still, carry them, no cutting, sucking or tourniquet, and to the vet.",
        "Cerca entre las rocas. Si les muerde: quietos, en brazos, sin cortar, chupar ni torniquete, y al veterinario.",
      ),
    });
  }
  if (inMonths(m, 10, 2)) {
    const wd = date.getDay();
    const weekend = wd === 0 || wd === 6;
    out.push({
      id: "hunting",
      level: weekend ? "warn" : "info",
      title: tx("Hunting season", "Temporada de caza"),
      why: weekend
        ? tx("It's the season and it's the weekend, when most hunts happen.", "Es temporada y es fin de semana, cuando más se caza.")
        : tx("It's the season, mostly on weekends and holidays.", "Es temporada, sobre todo fines de semana y festivos."),
      todo: tx(
        "Reflective vest for them, keep them close and stay on the path; if you hear shots or see hunt signs, leash them.",
        "Chaleco reflectante, cerca de ti y sin salir del sendero; si oyes disparos o ves carteles de batida, átalos.",
      ),
    });
  }
  if (inMonths(m, 7, 10) && (terrain.stillWater || !known)) {
    out.push({
      id: "algae",
      level: terrain.stillWater ? "warn" : "info",
      title: tx("Toxic algae", "Algas tóxicas"),
      why: terrain.stillWater
        ? tx("It's the season and there's still water (pond or reservoir) nearby.", "Es temporada y hay agua quieta (charca o embalse) cerca.")
        : tx("It's their season in still water.", "Es su temporada en agua quieta."),
      todo: tx(
        "Don't let them drink or bathe in still water with scum, a green-blue colour or an odd smell. Running water is safer.",
        "Que no beban ni se bañen en agua quieta con espuma, color verde-azulado u olor raro. El agua que corre es más segura.",
      ),
    });
  }
  if ((terrain.maxEleM ?? 0) >= 1500 && inMonths(m, 11, 4)) {
    out.push({
      id: "snow",
      level: "info",
      title: tx("Snow and ice", "Nieve y hielo"),
      why: tx("High ground in the cold months.", "Zona alta en meses fríos."),
      todo: tx(
        "Boots or paw balm, and check for ice balls between the toes.",
        "Botines o crema de almohadillas, y revisa bolas de hielo entre los dedos.",
      ),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rules in protected areas
// ---------------------------------------------------------------------------

export interface AreaRule {
  level: "no" | "leash" | "check";
  title: string;
  text: string;
  source: string;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/**
 * Curated rules for dogs in protected areas (Spain), then OSM's own tag, then
 * the general rule. Doñana: dogs banned (even on a leash) since 6 Nov 2026
 * (Orden 20 Oct 2026, BOJA 5 Nov 2026).
 */
export function areaRule(area: { name: string; national: boolean; dog?: string } | undefined, date: Date): AreaRule | null {
  if (!area) return null;
  const n = norm(area.name);
  if (n.includes("donana") && date >= new Date(2026, 10, 6)) {
    return {
      level: "no",
      title: tx("Dogs not allowed in Doñana", "Perros prohibidos en Doñana"),
      text: tx(
        "Since 6 November 2026 dogs can't enter Doñana's protected area, not even on a leash.",
        "Desde el 6 de noviembre de 2026 no pueden entrar en el espacio protegido de Doñana, tampoco atados.",
      ),
      source: tx("Order of 20 Oct 2026, BOJA 5 Nov 2026", "Orden de 20 de octubre de 2026, BOJA 05/11/2026"),
    };
  }
  if (n.includes("sierra nevada")) {
    return {
      level: "leash",
      title: tx("On a leash in Sierra Nevada", "Atados en Sierra Nevada"),
      text: tx(
        "Dogs must be kept on a leash in the protected area; some high zones are more restricted.",
        "Los perros tienen que ir atados en el espacio protegido; algunas zonas altas tienen más restricciones.",
      ),
      source: tx("Sierra Nevada National and Natural Park rules", "Normativa del Espacio Natural Sierra Nevada"),
    };
  }
  if (area.dog === "no") {
    return {
      level: "no",
      title: tx(`No dogs in ${area.name}`, `Sin perros en ${area.name}`),
      text: tx("The map marks this area as no dogs.", "El mapa marca esta zona como sin perros."),
      source: "OpenStreetMap",
    };
  }
  if (area.national) {
    return {
      level: "check",
      title: tx(`National park: ${area.name}`, `Parque nacional: ${area.name}`),
      text: tx(
        "In national parks dogs are often restricted or banned on some trails: check the park's rules before going.",
        "En los parques nacionales los perros suelen estar restringidos o prohibidos en algunos senderos: consulta la normativa del parque antes de ir.",
      ),
      source: tx("General rule; check the park", "Norma general; consulta el parque"),
    };
  }
  return {
    level: "leash",
    title: tx(`Protected area: ${area.name}`, `Espacio protegido: ${area.name}`),
    text: tx(
      "The usual rule is on a leash; check the park's plan for specific trails.",
      "Lo normal es llevarlos atados; consulta el plan del parque por si algún sendero tiene otra norma.",
    ),
    source: tx("General rule for natural parks", "Norma general de parques naturales"),
  };
}

// ---------------------------------------------------------------------------
// After the walk
// ---------------------------------------------------------------------------

/** What to check on them after the walk, by season. */
export function afterWalkChecks(date: Date): string[] {
  const m = date.getMonth() + 1;
  const out: string[] = [];
  if (inMonths(m, 5, 8)) out.push(tx("Grass awns: ears, eyes, between the toes, nose", "Espigas: orejas, ojos, entre los dedos, trufa"));
  if (inMonths(m, 3, 10)) out.push(tx("Ticks: neck, armpits, ears, groin", "Garrapatas: cuello, axilas, orejas, ingles"));
  out.push(tx("Pads: cuts, cracks or burns", "Almohadillas: cortes, grietas o quemaduras"));
  out.push(tx("Limping or stiffness", "Cojera o rigidez"));
  out.push(tx("Fresh water and rest", "Agua fresca y descanso"));
  return out;
}

/** Don't leave them in the car. */
export function carWarning(tempC: number, dogs: Dog[]): string | null {
  if (tempC < 18) return null;
  const who = dogNames(dogs);
  return tx(
    `Don't leave ${who} in the car, not even for a moment: at ${Math.round(tempC)} °C outside it goes over 40 °C inside within minutes, even in the shade with the windows open.`,
    `No dejes a ${who} en el coche, ni un momento: con ${Math.round(tempC)} °C fuera, dentro pasa de 40 °C en minutos, aunque esté a la sombra y con las ventanillas bajadas.`,
  );
}

/** Day after a hot or hard walk: something easy. */
export function restTomorrow(o: { tempMax: number; km: number; climbM: number; dogs: Dog[] }): string | null {
  const comfort = Math.min(...o.dogs.map((d) => d.comfortKm ?? Infinity));
  const hard = o.km >= (Number.isFinite(comfort) ? comfort : 15) || o.climbM >= 800;
  if (o.tempMax < 26 && !hard) return null;
  const who = dogNames(o.dogs);
  return tx(
    `Tomorrow, something easy for ${who}: a short, cool walk lets their pads and muscles recover.`,
    `Mañana, algo suave para ${who}: un paseo corto y fresco para que se recuperen almohadillas y músculos.`,
  );
}

/** Route longer or steeper than a dog is comfortable with. */
export function overComfort(dogs: Dog[], km: number, climbM: number): string | null {
  const over = dogs.filter((d) => (d.comfortKm && km > d.comfortKm * 1.1) || (d.comfortClimbM && climbM > d.comfortClimbM * 1.1));
  if (!over.length) return null;
  const who = dogNames(over);
  return tx(
    `Longer or steeper than ${who} usually ${over.length > 1 ? "do" : "does"} comfortably: plan breaks or a shorter version.`,
    `Es más larga o con más desnivel de lo que ${who} ${over.length > 1 ? "suelen" : "suele"} hacer cómodo: planea descansos o una versión más corta.`,
  );
}

// ---------------------------------------------------------------------------
// First aid (offline) and kit
// ---------------------------------------------------------------------------

export interface AidCard {
  id: string;
  title: string;
  signs: string;
  steps: string[];
  never?: string;
}

export function firstAid(): AidCard[] {
  return [
    {
      id: "heat",
      title: tx("Heatstroke", "Golpe de calor"),
      signs: tx(
        "Heavy panting, thick drool, very red or bluish gums, wobbling, vomiting, collapse.",
        "Jadeo muy fuerte, baba espesa, encías muy rojas o azuladas, tambaleo, vómitos, se tumba y no quiere seguir.",
      ),
      steps: [
        tx("Stop at once, into the shade.", "Para ya y ponlo a la sombra."),
        tx("Wet them with cool (not icy) water: belly, armpits, groin, paws.", "Mójalo con agua fresca (no helada): tripa, axilas, ingles y patas."),
        tx("Fan them; small sips of water if they want, don't force it.", "Dale aire; agua a sorbos si quiere, sin forzar."),
        tx("Vet straight away, even if they seem better: damage can show later.", "Al veterinario ya, aunque parezca que mejora: el daño puede aparecer después."),
      ],
      never: tx("Don't cover them with wet towels (traps heat) or use ice.", "No lo tapes con toallas mojadas (guardan el calor) ni uses hielo."),
    },
    {
      id: "processionary",
      title: tx("Processionary caterpillar", "Procesionaria"),
      signs: tx(
        "Sudden drooling, swollen tongue or lips, pawing at the mouth, vomiting.",
        "Babeo repentino, lengua o labios hinchados, se rasca la boca con la pata, vómitos.",
      ),
      steps: [
        tx("Remove hairs with gloves or tweezers, never bare hands.", "Retira los pelos con guantes o pinzas, nunca con la mano."),
        tx("Rinse the mouth with plenty of water WITHOUT rubbing.", "Lava la boca con mucha agua SIN frotar."),
        tx("Don't let them lick.", "Que no se lama."),
        tx("To the vet RIGHT NOW: the tongue can be damaged for good.", "Al veterinario YA: puede perder parte de la lengua."),
      ],
      never: tx("Don't rub: it breaks the hairs and releases more toxin.", "No frotes: rompe los pelos y suelta más veneno."),
    },
    {
      id: "viper",
      title: tx("Viper bite", "Mordedura de víbora"),
      signs: tx(
        "Two small marks, quick swelling (often on the face or a leg), pain, weakness.",
        "Dos marcas pequeñas, hinchazón rápida (a menudo en la cara o una pata), dolor, debilidad.",
      ),
      steps: [
        tx("Keep them calm and still; carry them if you can.", "Tranquilo y quieto; llévalo en brazos si puedes."),
        tx("Take off the collar if the bite is on the head or neck.", "Quita el collar si la mordedura es en la cabeza o el cuello."),
        tx("To the vet as fast as possible.", "Al veterinario lo antes posible."),
      ],
      never: tx("No cutting, sucking, tourniquet or ice.", "Ni cortar, ni chupar, ni torniquete, ni hielo."),
    },
    {
      id: "pad",
      title: tx("Cut or burnt pad", "Corte o quemadura en la almohadilla"),
      signs: tx("Limping, licking the paw, blood, blisters.", "Cojea, se lame la pata, sangre, ampollas."),
      steps: [
        tx("Rinse with clean water or saline.", "Lava con agua limpia o suero."),
        tx("Press with gauze if it bleeds.", "Aprieta con una gasa si sangra."),
        tx("Bandage or put on a boot; carry them on hot ground.", "Venda o pon un botín; en suelo caliente, en brazos."),
        tx("Vet if it's deep or keeps bleeding.", "Al veterinario si es profundo o no para de sangrar."),
      ],
    },
    {
      id: "foxtail",
      title: tx("Grass awn", "Espiga"),
      signs: tx(
        "Shaking the head, sneezing hard, a weeping eye, licking between the toes.",
        "Sacude la cabeza, estornuda fuerte, lagrimea un ojo, se lame entre los dedos.",
      ),
      steps: [
        tx("Remove it only if it's visible and comes out easily, with tweezers.", "Quítala solo si se ve y sale fácil, con pinzas."),
        tx("In the ear, nose or eye: don't poke, go to the vet today.", "En oído, nariz u ojo: no hurgues, al veterinario hoy."),
      ],
    },
    {
      id: "exhausted",
      title: tx("Exhaustion", "Agotamiento"),
      signs: tx("Lies down and won't go on, lags far behind, trembles.", "Se tumba y no quiere seguir, se queda muy atrás, tiembla."),
      steps: [
        tx("Rest in the shade with water.", "Descanso a la sombra con agua."),
        tx("Turn back by the easiest way; carry them if needed.", "Vuelve por lo más fácil; en brazos si hace falta."),
        tx("If they don't recover in 15 min or it's hot, treat it as heatstroke.", "Si no se recupera en 15 min o hace calor, trátalo como golpe de calor."),
      ],
    },
  ];
}

export function kitList(): string[] {
  return [
    tx("Water and a folding bowl", "Agua y cuenco plegable"),
    tx("Tick tweezers and fine tweezers", "Pinzas para garrapatas y pinzas finas"),
    tx("Gloves (processionary)", "Guantes (procesionaria)"),
    tx("Saline and gauze", "Suero fisiológico y gasas"),
    tx("Self-adhesive bandage", "Venda autoadhesiva"),
    tx("Chlorhexidine", "Clorhexidina"),
    tx("Paw balm and a pair of boots", "Crema de almohadillas y un par de botines"),
    tx("Reflective vest (hunting season)", "Chaleco reflectante (temporada de caza)"),
    tx("Spare leash", "Correa de repuesto"),
    tx("Your vet's phone number", "Teléfono de tu veterinario"),
  ];
}

/** The reminder after the walk: check them over (by season). */
export function dogCheckText(date: Date, dogs: Dog[], count = dogs.length): { title: string; body: string } {
  const who = dogNames(dogs, count);
  const items = afterWalkChecks(date).slice(0, -1);
  return {
    title: tx(`🐾 Check ${who}`, `🐾 Repaso a ${who}`),
    body: `${items.join(" · ")}. ${tx("Fresh water and rest.", "Agua fresca y descanso.")}`,
  };
}
