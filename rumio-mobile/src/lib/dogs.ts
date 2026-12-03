/**
 * The dogs you go out with (Settings → Con quién sales → Tus perros): what
 * matters for their safety on a trail. Pure: parsing and how to name them.
 */

import { getLanguage } from "./i18n";

export type DogAge = "puppy" | "adult" | "senior";
export type DogCoat = "short" | "long" | "double";

export interface Dog {
  id: string;
  name: string;
  /** Kg; unknown → we assume a medium dog (20 kg) and say so. */
  weightKg?: number;
  age: DogAge;
  breed?: string;
  /** Short muzzle (bulldog, pug, boxer, shih tzu…): heat hits them much earlier. */
  brachy: boolean;
  coat: DogCoat;
  /** Overweight. */
  overweight: boolean;
  /** Heart, breathing or joint problems. */
  heart: boolean;
  breathing: boolean;
  joints: boolean;
  /** Goes off-leash in the countryside. */
  offLeash: boolean;
  /** Reacts to (chases, barks at) livestock or other dogs. */
  reactive: boolean;
  likesWater: boolean;
  /** Km and climb they do comfortably (optional). */
  comfortKm?: number;
  comfortClimbM?: number;
  /** Local photo (file:// in the app's documents), optional. */
  photo?: string;
}

export const DEFAULT_WEIGHT_KG = 20;

export function newDog(n: number): Dog {
  return {
    id: `d${Date.now().toString(36)}${n}`,
    name: "",
    age: "adult",
    brachy: false,
    coat: "short",
    overweight: false,
    heart: false,
    breathing: false,
    joints: false,
    offLeash: false,
    reactive: false,
    likesWater: false,
  };
}

const num = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 10) / 10 : undefined;
const str = (v: unknown, max: number): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;

/** Validate what was saved (anything odd → safe defaults). */
export function parseDogs(raw: unknown): Dog[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 6).map((r, i) => {
    const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    return {
      id: str(o.id, 40) ?? `d${i}`,
      name: str(o.name, 30) ?? "",
      weightKg: num(o.weightKg, 0.5, 120),
      age: o.age === "puppy" || o.age === "senior" ? o.age : "adult",
      breed: str(o.breed, 40),
      brachy: o.brachy === true,
      coat: o.coat === "long" || o.coat === "double" ? o.coat : "short",
      overweight: o.overweight === true,
      heart: o.heart === true,
      breathing: o.breathing === true,
      joints: o.joints === true,
      offLeash: o.offLeash === true,
      reactive: o.reactive === true,
      likesWater: o.likesWater === true,
      comfortKm: num(o.comfortKm, 1, 80),
      comfortClimbM: num(o.comfortClimbM, 50, 4000),
      photo: str(o.photo, 500),
    };
  });
}

/** Breeds with a short muzzle, to tick the box for you when you type the breed. */
const BRACHY = /bulldog|bull dog|carlino|pug|boxer|shih ?tzu|pekin|boston|cavalier|lhasa|dogo de burdeos|bordeaux|bullmastiff|mastín napolitano|chow|shar ?pei|affenpinscher|griff[oó]n|japanese chin|chin japon[eé]s/i;
const DOUBLE = /husky|malamute|samoyedo|samoyed|pastor alem[aá]n|german shepherd|akita|shiba|chow|golden|terranova|newfoundland|san bernardo|saint bernard|montaña de los pirineos|pyrenean|border collie|pastor australiano|australian shepherd|spitz|pomerania|keeshond|corgi|mast[ií]n|leonberger|bern[eé]s|bernese/i;

export function breedHints(breed: string): { brachy: boolean; double: boolean } {
  return { brachy: BRACHY.test(breed), double: DOUBLE.test(breed) };
}

/**
 * How to call them in a sentence: "Luna", "Luna y Toby", "Luna, Toby y Kira";
 * without names, "tu perro" / "tus perros". `count` covers dogs set only by number.
 */
export function dogNames(dogs: Dog[], count = dogs.length, lang: "es" | "en" = getLanguage()): string {
  const names = dogs.map((d) => d.name.trim()).filter(Boolean);
  const n = Math.max(count, dogs.length);
  if (n <= 0) return "";
  if (names.length === n) {
    if (n === 1) return names[0];
    const and = lang === "es" ? " y " : " and ";
    return `${names.slice(0, -1).join(", ")}${and}${names[n - 1]}`;
  }
  if (lang === "en") return n === 1 ? "your dog" : "your dogs";
  return n === 1 ? "tu perro" : "tus perros";
}

/** "a Luna" / "a Luna y Toby" / "a tu perro" (Spanish personal "a"). */
export function aNames(dogs: Dog[], count?: number): string {
  return `a ${dogNames(dogs, count)}`;
}

/** Plural verbs: "Luna está" vs "Luna y Toby están". */
export const plural = (dogs: Dog[], count = dogs.length) => Math.max(count, dogs.length) > 1;
