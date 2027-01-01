import { dogNames, type Dog } from "./dogs";
import { tx } from "./i18n";
import { litres, waterFor } from "./petCare";

/**
 * What to put in the backpack for this walk, this weather and these dogs.
 * Short on purpose: each line is there for a reason, and says it.
 */

export type PackGroup = "base" | "weather" | "dogs";

export interface PackItem {
  key: string;
  group: PackGroup;
  label: string;
  why?: string;
}

export interface PackInput {
  walkMin: number;
  people: number;
  dogs: Dog[];
  tMax?: number;
  tMin?: number;
  rainProb?: number;
  /** Back with little light left, or after dark. */
  lateLight?: boolean;
  /** Lunch time falls on the trail. */
  lunchOnTrail?: boolean;
  /** Rivers, fords, mud: feet may get wet. */
  wet?: boolean;
  /** Month, 1–12. */
  month: number;
}

const half = (n: number) => Math.round(n * 2) / 2;

/** Litres for the people: half a litre an hour, more in the heat. */
export function peopleWater(walkMin: number, people: number, tMax = 20): number {
  const perHour = tMax >= 28 ? 0.75 : 0.5;
  return Math.max(0.5, half((walkMin / 60) * perHour)) * Math.max(1, people);
}

export function packingList(o: PackInput): PackItem[] {
  const hours = o.walkMin / 60;
  const tMax = o.tMax ?? 20;
  const out: PackItem[] = [
    {
      key: "water",
      group: "base",
      label: tx(`Water: ${litres(peopleWater(o.walkMin, o.people, tMax))}`, `Agua: ${litres(peopleWater(o.walkMin, o.people, tMax))}`),
      why: o.people > 1 ? tx(`For ${o.people} people`, `Para ${o.people} personas`) : undefined,
    },
    o.lunchOnTrail
      ? { key: "food", group: "base", label: tx("Packed lunch", "Comida"), why: tx("Lunch time catches you walking", "La hora de comer os pilla andando") }
      : { key: "food", group: "base", label: hours >= 2 ? tx("Snack", "Algo de picar") : tx("A bite to eat", "Un tentempié") },
    { key: "phone", group: "base", label: tx("Charged phone", "Móvil cargado"), why: hours >= 3 ? tx("And a power bank: it's a long one", "Y batería externa: es larga") : undefined },
    { key: "shoes", group: "base", label: tx("Shoes with good grip", "Calzado que agarre") },
    { key: "aid", group: "base", label: tx("Small first-aid kit", "Botiquín pequeño") },
  ];
  const add = (key: string, group: PackGroup, label: string, why?: string) => out.push({ key, group, label, why });

  if ((o.rainProb ?? 0) >= 30) add("rain", "weather", tx("Raincoat", "Chubasquero"), tx(`${o.rainProb}% chance of rain`, `${o.rainProb} % de lluvia`));
  if ((o.tMin ?? 15) <= 7 || tMax <= 13) add("warm", "weather", tx("Warm layer", "Ropa de abrigo"), tx(`${Math.round(o.tMin ?? tMax)}° at its coldest`, `${Math.round(o.tMin ?? tMax)}° de mínima`));
  if (tMax >= 22 || (o.month >= 4 && o.month <= 9)) add("sun", "weather", tx("Cap and sunscreen", "Gorra y crema solar"));
  if (o.lateLight) add("lamp", "weather", tx("Head torch", "Linterna frontal"), tx("You finish close to dark", "Acabáis con poca luz"));
  if (o.wet) add("socks", "weather", tx("Spare socks", "Calcetines de repuesto"), tx("There's water on the way", "Hay agua por el camino"));

  if (o.dogs.length) {
    const who = dogNames(o.dogs);
    add("dogwater", "dogs", tx(`Water for ${who}: ${litres(waterFor(o.dogs, hours, tMax).total)}`, `Agua para ${who}: ${litres(waterFor(o.dogs, hours, tMax).total)}`), tx("And a folding bowl", "Y un cuenco plegable"));
    add("leash", "dogs", tx("Leash and harness", "Correa y arnés"));
    add("bags", "dogs", tx("Poo bags", "Bolsas"));
    if (hours >= 2) add("treats", "dogs", tx("Food or treats", "Comida o premios"));
    add("tweezers", "dogs", tx("Tick tweezers", "Pinzas para garrapatas"));
    if (o.wet || (o.rainProb ?? 0) >= 30) add("towel", "dogs", tx("Towel for the car", "Toalla para el coche"));
  }
  return out;
}

export const PACK_GROUPS: { key: PackGroup; label: () => string }[] = [
  { key: "weather", label: () => tx("For the day", "Por el día que hace") },
  { key: "dogs", label: () => tx("For the dogs", "Para los perros") },
  { key: "base", label: () => tx("The usual", "Lo de siempre") },
];
