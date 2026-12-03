/**
 * "Perro perdido": what to do in the first hours, the last-seen point, and a
 * notice to share. Kept only on the phone (a small JSON file), so it survives
 * closing the app while you look for them.
 */
import { File, Paths } from "expo-file-system";

import type { Dog } from "./dogs";
import { tx } from "./i18n";

export interface Spot {
  lat: number;
  lng: number;
  /** ms since epoch. */
  at: number;
}

export interface LostState {
  dogId?: string;
  lastSeen?: Spot;
  /** The car, or the start of the route (dogs often go back there). */
  car?: { lat: number; lng: number };
  route?: string;
  phone?: string;
  /** Collar, colour, marks, chip number… */
  marks?: string;
  /** Checklist steps done. */
  done: string[];
  startedAt?: number;
}

export type StepAction =
  | { kind: "tel"; number: string; label: string }
  | { kind: "url"; url: string; label: string }
  | { kind: "car" }
  | { kind: "vets" }
  | { kind: "share" };

export interface LostStep {
  id: string;
  icon: string;
  title: () => string;
  text: () => string;
  actions?: StepAction[];
}

/** First hours, in order. Calm and practical; what rescuers and vets advise. */
export const LOST_STEPS: LostStep[] = [
  {
    id: "stay",
    icon: "📍",
    title: () => tx("Stay where you last saw them", "Quédate donde lo viste por última vez"),
    text: () =>
      tx(
        "Save the spot below. Call their name in a calm, normal voice and crouch down. Don't run after them: it pushes them further away.",
        "Guarda el punto aquí abajo. Llámalo por su nombre con voz tranquila y agáchate. No corras detrás: lo alejas más.",
      ),
  },
  {
    id: "scent",
    icon: "👕",
    title: () => tx("Leave something that smells of you", "Deja una prenda con tu olor"),
    text: () =>
      tx(
        "If you have to move, leave a worn piece of clothing (and water) at the last-seen spot. Many dogs come back to it, often at dawn or dusk.",
        "Si tienes que moverte, deja una prenda usada (y agua) en el último punto donde lo viste. Muchos vuelven a ese olor, a menudo al amanecer o al atardecer.",
      ),
  },
  {
    id: "car",
    icon: "🚗",
    title: () => tx("Someone at the car or the start", "Alguien en el coche o en el inicio"),
    text: () =>
      tx(
        "Dogs often go back to the car or the start of the route. If you're two, one waits there with the door open and something of yours.",
        "Suelen volver al coche o al inicio de la ruta. Si vais dos, uno espera allí con la puerta abierta y algo vuestro.",
      ),
    actions: [{ kind: "car" }],
  },
  {
    id: "guardia",
    icon: "🚓",
    title: () => tx("Call the Guardia Civil (062)", "Llama a la Guardia Civil (062)"),
    text: () =>
      tx(
        "In the countryside, their nature service (SEPRONA) handles it. If anyone is in danger, 112.",
        "En el campo lo lleva su servicio de naturaleza (SEPRONA). Si hay peligro para alguien, 112.",
      ),
    actions: [
      { kind: "tel", number: "062", label: "062" },
      { kind: "tel", number: "112", label: "112" },
    ],
  },
  {
    id: "police",
    icon: "🏛️",
    title: () => tx("Tell the local police and town hall", "Avisa a la Policía Local y al ayuntamiento"),
    text: () =>
      tx(
        "Of the village nearest to where you lost them: they handle stray dog pick-ups.",
        "Del pueblo más cercano a donde se perdió: se encargan de la recogida de animales.",
      ),
  },
  {
    id: "chip",
    icon: "🔖",
    title: () => tx("Report it to the microchip registry", "Comunica la pérdida al registro del microchip"),
    text: () =>
      tx(
        "Within a month. In Andalucía, RAIA (your vet can do it too). In other regions, their own registry. Whoever scans the chip will see it's lost.",
        "Tienes un mes de plazo. En Andalucía, el RAIA (también lo puede hacer tu veterinario). En otras comunidades, su registro. Quien lea el chip verá que está perdido.",
      ),
    // RAIA's phone, per the Junta de Andalucía's FAQ on pets (also raia@raia.org).
    actions: [{ kind: "tel", number: "954542701", label: "RAIA 954 542 701" }],
  },
  {
    id: "shelters",
    icon: "🏠",
    title: () => tx("Vets, shelters and the pound", "Veterinarios, protectoras y perrera"),
    text: () =>
      tx(
        "Call those around with their photo and chip number: someone may bring them in.",
        "Llama a los de la zona con su foto y número de chip: alguien puede llevarlo allí.",
      ),
    actions: [{ kind: "vets" }],
  },
  {
    id: "share",
    icon: "📣",
    title: () => tx("Share the notice", "Comparte el aviso"),
    text: () =>
      tx(
        "Send it to village groups, hiking groups and social networks. Go back to the spot at dawn and dusk.",
        "Mándalo a grupos del pueblo, de senderismo y a redes. Vuelve al sitio al amanecer y al atardecer.",
      ),
    actions: [{ kind: "share" }],
  },
];

export const mapsLink = (lat: number, lng: number) => `https://maps.google.com/?q=${lat.toFixed(5)},${lng.toFixed(5)}`;

function when(at: number, now: Date): string {
  const d = new Date(at);
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return tx(`today at ${hm}`, `hoy a las ${hm}`);
  return `${d.toLocaleDateString(tx("en-GB", "es-ES"), { day: "numeric", month: "long" })}, ${hm}`;
}

/** The text to share (WhatsApp, groups…). */
export function lostNotice(s: LostState, dog: Dog | undefined, now: Date = new Date()): string {
  const name = dog?.name?.trim();
  const lines = [tx(`🆘 LOST DOG${name ? `: ${name.toUpperCase()}` : ""}`, `🆘 PERRO PERDIDO${name ? `: ${name.toUpperCase()}` : ""}`)];
  const about = [dog?.breed?.trim(), dog?.weightKg ? `${dog.weightKg} kg` : ""].filter(Boolean).join(", ");
  if (about) lines.push(about);
  if (s.marks?.trim()) lines.push(s.marks.trim());
  if (s.lastSeen) {
    lines.push(tx(`Last seen ${when(s.lastSeen.at, now)}`, `Visto por última vez ${when(s.lastSeen.at, now)}`) + (s.route ? tx(` on the route "${s.route}"`, ` en la ruta «${s.route}»`) : "") + ":");
    lines.push(mapsLink(s.lastSeen.lat, s.lastSeen.lng));
  } else if (s.route) {
    lines.push(tx(`Lost on the route "${s.route}".`, `Perdido en la ruta «${s.route}».`));
  }
  lines.push(
    tx(
      "Don't chase them: they may be scared. Call or message, and if you can, keep them with you or tell us where they went.",
      "No lo persigas: puede estar asustado. Llama o escribe y, si puedes, retenlo o dinos hacia dónde fue.",
    ),
  );
  if (s.phone?.trim()) lines.push(`📞 ${s.phone.trim()}`);
  return lines.join("\n");
}

const FILE = "rumio-lost-dog.json";
const file = () => new File(Paths.document, FILE);

export function parseLost(raw: unknown): LostState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<LostState>;
  const spot = (x: unknown): Spot | undefined => {
    const v = x as Spot | undefined;
    return v && Number.isFinite(v.lat) && Number.isFinite(v.lng) ? { lat: v.lat, lng: v.lng, at: Number(v.at) || 0 } : undefined;
  };
  const car = r.car && Number.isFinite(r.car.lat) && Number.isFinite(r.car.lng) ? { lat: r.car.lat, lng: r.car.lng } : undefined;
  return {
    dogId: typeof r.dogId === "string" ? r.dogId : undefined,
    lastSeen: spot(r.lastSeen),
    car,
    route: typeof r.route === "string" ? r.route.slice(0, 120) : undefined,
    phone: typeof r.phone === "string" ? r.phone.slice(0, 30) : undefined,
    marks: typeof r.marks === "string" ? r.marks.slice(0, 300) : undefined,
    done: Array.isArray(r.done) ? r.done.filter((x): x is string => typeof x === "string") : [],
    startedAt: Number.isFinite(r.startedAt) ? r.startedAt : undefined,
  };
}

export function loadLost(): LostState | null {
  try {
    const f = file();
    return f.exists ? parseLost(JSON.parse(f.textSync())) : null;
  } catch {
    return null;
  }
}

export function saveLost(s: LostState): void {
  try {
    const f = file();
    f.create({ overwrite: true });
    f.write(JSON.stringify(s));
  } catch {
    // Best effort: the screen still works for this session.
  }
}

/** Found! Forget the search, but keep the phone for next time. */
export function clearLost(): void {
  const phone = loadLost()?.phone;
  try {
    const f = file();
    if (f.exists) f.delete();
  } catch {
    // ignore
  }
  if (phone) saveLost({ phone, done: [] });
}

/** Now, in ms (kept out of components for the React Compiler's purity rule). */
export const stamp = () => Date.now();
