/**
 * Hand-checked editorial facts for the showcase. Everything here comes from a
 * route's own guide or from OpenStreetMap; nothing is invented. Keep it small:
 * anything that can be derived from the API should be.
 */

/** How a guided linear route is usually walked (from its guide). */
export const HOW: Record<number, { mode: "iv" | "ida"; dir?: "up" | "down" }> = {
  592: { mode: "ida", dir: "up" }, // Caminito del Rey: one way, shuttle back
  596: { mode: "ida", dir: "up" }, // El Pinsapar: one way (shown in the trace's direction)
  593: { mode: "iv" },
  594: { mode: "iv" },
  65: { mode: "iv" },
  318: { mode: "iv" },
  1139: { mode: "iv" },
};

/** Location line under the title on cards. */
export const AREA: Record<number, string> = {
  592: "Ardales",
  593: "Sierra Nevada",
  594: "Hasta el Salto de los Órganos",
  595: "Monachil",
  596: "Sierra de Grazalema",
  65: "Zahara de la Sierra",
  318: "Sierra de Grazalema",
  1139: "El Torcal de Antequera",
  1140: "Nerja",
};

export const TITLE_FIX: Record<number, string> = { 595: "Los Cahorros de Monachil" };

/** Card overrides taken from the guide when the trace alone misleads. */
export const CARD_DIST: Record<number, string> = { 592: "6 km con accesos" };
export const CARD_TIME: Record<number, string> = { 592: "3–4 h" };

/** Extra line on a route row (e.g. the usual direction of a one-way route). */
export const ROW_NOTE: Record<number, (down: number, time: string) => string> = {
  596: (down, time) => `Bajando desde la CA-9104, como lo hace la mayoría: +${down} m, ${time}.`,
};

export interface Province {
  key: string;
  name: string;
  /** Google Places photo for the tile: place id + index into its photos. */
  photo: { place: string; index: number; caption: string };
  intro?: string;
  seo?: string;
  faq?: [string, string][];
}

export const PROVINCES: Province[] = [
  { key: "malaga", name: "Málaga", photo: { place: "", index: 0, caption: "Paisaje de Málaga" } },
  { key: "granada", name: "Granada", photo: { place: "", index: 0, caption: "Paisaje de Granada" } },
  {
    key: "almeria",
    name: "Almería",
    photo: { place: "ChIJcdoArG6Neg0RUP0XIHgiQYA", index: 0, caption: "Parque Natural del Cabo de Gata-Níjar" },
  },
  {
    key: "cadiz",
    name: "Cádiz",
    photo: { place: "", index: 0, caption: "Paisaje de Cádiz" },
    intro:
      "entre la Sierra de Grazalema, Los Alcornocales y el Estrecho, con distancia, desnivel, agua y si puedes ir con tu perro.",
    seo:
      "La provincia de Cádiz reúne dos de los parques naturales más llovidos y verdes de Andalucía. En la Sierra de Grazalema están las rutas más conocidas, como la Garganta Verde, el Pinsapar o el río Majaceite; en Los Alcornocales, los bosques de quejigos y canutos; y junto al Estrecho, senderos con vistas a África. La mejor época es la primavera y el otoño; en verano conviene salir temprano y elegir rutas con agua y sombra.",
    faq: [
      [
        "¿Cuál es la ruta más bonita de Cádiz?",
        "La Garganta Verde, El Pinsapar y el río Majaceite, las tres en la Sierra de Grazalema, son las más conocidas y tienen guía completa en Rumio.",
      ],
      [
        "¿Qué rutas de Cádiz se pueden hacer con perro?",
        "Filtra por «Con perro»: verás las que tienen agua y sombra en el camino, como el río Majaceite. En los espacios protegidos deben ir siempre atados, y en las rutas con permiso consulta las normas al pedirlo.",
      ],
      [
        "¿Hace falta permiso para alguna ruta?",
        "Sí. La Garganta Verde y El Pinsapar necesitan autorización gratuita del Parque Natural Sierra de Grazalema (Centro de Visitantes de El Bosque), con plazas limitadas. En El Pinsapar, del 1 de junio al 15 de octubre solo se puede ir con guía autorizado. Lo indicamos en cada ficha.",
      ],
    ],
  },
  {
    key: "huelva",
    name: "Huelva",
    photo: { place: "ChIJs18-YwZwEQ0RFCeh_CweVEc", index: 1, caption: "Parque Natural Sierra de Aracena y Picos de Aroche" },
  },
  { key: "jaen", name: "Jaén", photo: { place: "", index: 0, caption: "Paisaje de Jaén" } },
  {
    key: "cordoba",
    name: "Córdoba",
    photo: { place: "ChIJMxWyAwAnEw0RXmq1VJ5ysJA", index: 2, caption: "Parque Natural Sierra de Hornachuelos" },
  },
  {
    key: "sevilla",
    name: "Sevilla",
    photo: { place: "ChIJYxEFUD4GEw0Rg6jOHBhMWT0", index: 0, caption: "Cascada del Huéznar" },
  },
];

/** Province tiles without their own place borrow a featured route's guide photo. */
export const PROVINCE_ROUTE_PHOTO: Record<string, number> = { malaga: 592, granada: 593, cadiz: 65, jaen: 594 };

export const PROVINCE_BY_KEY: Record<string, Province> = Object.fromEntries(PROVINCES.map((p) => [p.key, p]));

export const GENERIC_FAQ: [string, string][] = [
  [
    "¿Puedo seguir las rutas sin cobertura?",
    "Sí, con la app de Rumio: descargas la ruta y te guía sin conexión, con aviso si te sales del camino.",
  ],
];

/** Android preview build of the app. */
export const APP = {
  version: "1.9.0",
  sizeMb: 54,
  apkUrl: "https://github.com/SirAllap/rumio/releases/download/preview-apk/rumio-preview.apk",
  releaseUrl: "https://github.com/SirAllap/rumio/releases/tag/preview-apk",
  repoUrl: "https://github.com/SirAllap/rumio",
};

/** Which guide photo is the cover (index into guide.photos); default 0. */
export const COVER_IDX: Record<number, number> = { 592: 2, 1139: 1, 1140: 1 };
