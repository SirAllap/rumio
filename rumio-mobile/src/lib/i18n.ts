/**
 * Minimal translation layer: Spanish by default (falling back to English), no
 * dependencies. Screens call `t("key")`; new strings are added to BOTH
 * dictionaries below. `useLang()` re-renders the caller when the language
 * changes (Settings), so a switch applies immediately.
 */
import { useSyncExternalStore } from "react";

export type Lang = "es" | "en";

const en = {
  // Recording
  "rec.distance": "Distance",
  "rec.time": "Time",
  "rec.moving": "Moving",
  "rec.speed": "Speed",
  "rec.altitude": "Altitude",
  "rec.gain": "Elev. gain",
  "rec.toStart": "To start",
  "rec.pace": "Pace",
  "rec.pause": "Pause",
  "rec.resume": "Resume",
  "rec.paused": "Paused",
  "rec.stop": "Stop",
  "rec.waypoint": "Waypoint",
  "rec.kmAlert": "Kilometre {km}",
  // Summary
  "sum.title": "Route finished",
  "sum.distance": "Distance",
  "sum.time": "Total time",
  "sum.moving": "Moving time",
  "sum.avgSpeed": "Avg speed",
  "sum.ascent": "Ascent",
  "sum.descent": "Descent",
  "sum.highest": "Highest point",
  "sum.profile": "Elevation profile",
  "sum.splits": "Splits per km",
  "sum.turnAt": "turnaround at km {km}",
  "sum.kind.loop": "Loop",
  "sum.kind.out_and_back": "Out and back",
  "sum.kind.point_to_point": "One way (different start and end)",
  "sum.noAltitude": "No altitude data was recorded.",
  // Route map
  "map.start": "Start",
  "map.finish": "Finish",
  "map.startFinish": "Start and finish",
  "map.turn": "Turnaround",
  "map.turnAt": "Turnaround · km {km}",
  "map.kind.loop": "Loop",
  "map.kind.out_and_back": "Out and back",
  "map.kind.point_to_point": "One way",
  "map.outLegend": "Outbound (arrows)",
  "map.backLegend": "Return",
  // Following a route
  "nav.remaining": "Remaining",
  "nav.offTrack": "Off track",
  "nav.offRoute": "Off route — {m} m from the trail",
  "nav.locationOff": "Location is off — enable it to follow your position.",
  "nav.arrived": "You've reached the end",
  "nav.next": "Next",
  "nav.exit": "Exit navigation",
  "nav.hint.straight": "Keep going",
  "nav.hint.right": "Turn right",
  "nav.hint.left": "Turn left",
  "nav.hint.back": "Turn around",
  "nav.hint.off": "Head back to the trail",
  "nav.voiceOn": "Voice on",
  "nav.voiceOff": "Voice off",
  "nav.say.off": "You have left the trail",
  "nav.say.back": "Back on the trail",
  "nav.say.arrived": "You have reached the end",
  "nav.say.km1": "1 kilometre left",
  "nav.say.kmN": "{km} kilometres left",
  // History
  "hist.title": "History",
  "hist.open": "History and records",
  "hist.empty": "You haven't recorded or uploaded any routes yet.",
  "hist.routes": "Routes",
  "hist.distance": "Distance",
  "hist.climb": "Climb",
  "hist.time": "Time",
  "hist.lastMonths": "Last 6 months (km)",
  "hist.records": "Personal records",
  "hist.longest": "Longest route",
  "hist.mostClimb": "Most climbing",
  "hist.longestTime": "Longest outing",
  "hist.loadError": "Couldn't load your history. Pull down to retry.",
  "trim.title": "Trim the track",
  "trim.hint": "Drag the ends to cut off the start or the finish (e.g. the walk to the car).",
  "trim.reset": "Restore the full track",
  "card.away": "{km} away",
  "filter.type": "Route type",
  "filter.type.loop": "Loop",
  "filter.type.out_and_back": "Out and back",
  "filter.type.point_to_point": "One way",
} as const;

export type Key = keyof typeof en;

const es: Record<Key, string> = {
  "rec.distance": "Distancia",
  "rec.time": "Tiempo",
  "rec.moving": "En movimiento",
  "rec.speed": "Velocidad",
  "rec.altitude": "Altitud",
  "rec.gain": "Desnivel +",
  "rec.toStart": "Al inicio",
  "rec.pace": "Ritmo",
  "rec.pause": "Pausa",
  "rec.resume": "Reanudar",
  "rec.paused": "En pausa",
  "rec.stop": "Terminar",
  "rec.waypoint": "Marcar punto",
  "rec.kmAlert": "Kilómetro {km}",
  "sum.title": "Ruta terminada",
  "sum.distance": "Distancia",
  "sum.time": "Tiempo total",
  "sum.moving": "En movimiento",
  "sum.avgSpeed": "Vel. media",
  "sum.ascent": "Subida",
  "sum.descent": "Bajada",
  "sum.highest": "Punto más alto",
  "sum.profile": "Perfil de altura",
  "sum.splits": "Parciales por km",
  "sum.turnAt": "giro en el km {km}",
  "sum.kind.loop": "Circular",
  "sum.kind.out_and_back": "Ida y vuelta",
  "sum.kind.point_to_point": "Lineal (inicio y final distintos)",
  "sum.noAltitude": "No se grabó la altitud.",
  "map.start": "Inicio",
  "map.finish": "Final",
  "map.startFinish": "Inicio y final",
  "map.turn": "Giro",
  "map.turnAt": "Giro · km {km}",
  "map.kind.loop": "Circular",
  "map.kind.out_and_back": "Ida y vuelta",
  "map.kind.point_to_point": "Lineal",
  "map.outLegend": "Ida (con flechas)",
  "map.backLegend": "Vuelta",
  "nav.remaining": "Quedan",
  "nav.offTrack": "Fuera del camino",
  "nav.offRoute": "Fuera de ruta — a {m} m del camino",
  "nav.locationOff": "La ubicación está desactivada. Actívala para ver tu posición.",
  "nav.arrived": "Has llegado al final",
  "nav.next": "Siguiente",
  "nav.exit": "Salir del seguimiento",
  "nav.hint.straight": "Sigue recto",
  "nav.hint.right": "Gira a la derecha",
  "nav.hint.left": "Gira a la izquierda",
  "nav.hint.back": "Date la vuelta",
  "nav.hint.off": "Vuelve al camino",
  "nav.voiceOn": "Voz activada",
  "nav.voiceOff": "Voz desactivada",
  "nav.say.off": "Te has salido del camino",
  "nav.say.back": "De vuelta en el camino",
  "nav.say.arrived": "Has llegado al final",
  "nav.say.km1": "Queda un kilómetro",
  "nav.say.kmN": "Quedan {km} kilómetros",
  "hist.title": "Historial",
  "hist.open": "Historial y récords",
  "hist.empty": "Todavía no has grabado ni subido ninguna ruta.",
  "hist.routes": "Rutas",
  "hist.distance": "Distancia",
  "hist.climb": "Desnivel",
  "hist.time": "Tiempo",
  "hist.lastMonths": "Últimos 6 meses (km)",
  "hist.records": "Récords personales",
  "hist.longest": "Ruta más larga",
  "hist.mostClimb": "Más desnivel",
  "hist.longestTime": "Salida más larga",
  "hist.loadError": "No se pudo cargar tu historial. Desliza hacia abajo para reintentar.",
  "trim.title": "Recortar el track",
  "trim.hint": "Arrastra los extremos para quitar el principio o el final (por ejemplo, el paseo hasta el coche).",
  "trim.reset": "Recuperar el track completo",
  "card.away": "a {km}",
  "filter.type": "Tipo de ruta",
  "filter.type.loop": "Circular",
  "filter.type.out_and_back": "Ida y vuelta",
  "filter.type.point_to_point": "Lineal",
};

const dictionaries: Record<Lang, Record<Key, string>> = { es, en };

/** The device's language, restricted to the ones we ship. Spanish if unknown. */
export function detectLanguage(): Lang {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale ?? "";
    return loc.toLowerCase().startsWith("en") ? "en" : "es";
  } catch {
    return "es";
  }
}

let current: Lang = detectLanguage();
const listeners = new Set<() => void>();

export function getLanguage(): Lang {
  return current;
}

export function setLanguage(lang: Lang): void {
  if (lang === current) return;
  current = lang;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Look up `key` in the current language (English as the fallback). */
export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = dictionaries[current][key] ?? en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  }
  return s;
}

/** Subscribes a component to language changes; returns the active language. */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLanguage, getLanguage);
}
