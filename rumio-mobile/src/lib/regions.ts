/** Display names for the server's region slugs (core/regions.py). */
export const REGION_LABELS: Record<string, string> = {
  andalucia: "Andalucía",
  aragon: "Aragón",
  asturias: "Asturias",
  baleares: "Islas Baleares",
  canarias: "Canarias",
  cantabria: "Cantabria",
  castilla_la_mancha: "Castilla-La Mancha",
  castilla_y_leon: "Castilla y León",
  catalonia: "Cataluña",
  extremadura: "Extremadura",
  galicia: "Galicia",
  la_rioja: "La Rioja",
  madrid: "Comunidad de Madrid",
  murcia: "Región de Murcia",
  navarra: "Navarra",
  pais_vasco: "País Vasco",
  valencia: "Comunidad Valenciana",
};

export function regionLabel(slug: string | undefined): string {
  return slug ? (REGION_LABELS[slug] ?? "") : "";
}

/** Display names for the server's province slugs (core/provinces.py). */
export const PROVINCE_LABELS: Record<string, string> = {
  almeria: "Almería",
  cadiz: "Cádiz",
  cordoba: "Córdoba",
  granada: "Granada",
  huelva: "Huelva",
  jaen: "Jaén",
  malaga: "Málaga",
  sevilla: "Sevilla",
};

export function provinceLabel(slug: string | undefined): string {
  return slug ? (PROVINCE_LABELS[slug] ?? "") : "";
}
