/**
 * Minimal translation layer: Spanish by default (falling back to English), no
 * dependencies. Screens call `t("key")`; new strings are added to BOTH
 * dictionaries below. `useLang()` re-renders the caller when the language
 * changes (Settings), so a switch applies immediately.
 */
import { useSyncExternalStore } from "react";

import { getUnits, subscribeUnits } from "./units";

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
  "nav.offRoute": "Off route — {d} from the trail",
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
  // Settings
  "set.language": "Language",
  "set.langAuto": "Automatic",
  "set.units": "Units",
  "set.metric": "Metric (km, m)",
  "set.imperial": "Imperial (mi, ft)",
  "set.voice": "Spoken alerts while following a route",
  "set.voiceHint": "Off by default. Vibration alerts are always on.",
  "set.theme": "Theme",
  "set.themeAuto": "Automatic",
  "set.themeLight": "Light",
  "set.themeDark": "Dark",
  "set.themeHint": "Applies the next time you open the app.",
  // Record screen (existing UI)
  "r.permission": "Permission needed",
  "r.permissionBody": "Location access is required to record a route.",
  "r.locOff": "Location is off",
  "r.locOffBody": "Enable location access for Rumio in Settings to record a route.",
  "r.notNow": "Not now",
  "r.openSettings": "Open settings",
  "r.bgOff": "Background location off",
  "r.bgOffBody": "For accurate tracking with your phone locked or in your pocket, allow location access “All the time” in Settings. Recording will continue while the app is open.",
  "r.continue": "Continue",
  "r.gpsFail": "Couldn't start GPS",
  "r.gpsFailBody": "Location tracking is unavailable right now. Please try again.",
  "r.noFix": "No fix yet",
  "r.noFixBody": "Wait for a GPS fix before dropping a waypoint.",
  "r.notEnough": "Not enough data",
  "r.notEnoughBody": "Record at least a few seconds of movement.",
  "r.tooShort": "Route too short",
  "r.tooShortBody": "Keep recording — a route needs at least {m} m before you can save it.",
  "r.titleRequired": "Title required",
  "r.titleRequiredBody": "Give your route a title.",
  "r.uploadFailed": "Upload failed",
  "r.restored": "Restored your last recording — finish and upload it below.",
  "r.shareLive": "Share live location",
  "r.shareLiveHint": "Friends can follow your activity on a live map.",
  "r.start": "Start recording",
  "r.orPlan": "Or plan a route on the map",
  "r.orImport": "Or import a GPX file",
  "r.shareLink": "Share live link",
  "r.upload": "Upload route",
  "r.discard": "Discard",
  "r.wpTitle": "Name this waypoint",
  "r.cancel": "Cancel",
  "r.save": "Save",
  "r.selectActivity": "Select an activity",
  "r.routeTitle": "Route title",
  "r.mapUnavailable": "Map preview unavailable — recording still works.",
  "r.wpNote": "{n} waypoint(s) will be saved with this route.",
  // Tabs + Explore
  "tab.explore": "Explore",
  "tab.feed": "Feed",
  "tab.record": "Record",
  "tab.challenges": "Challenges",
  "tab.profile": "Profile",
  "x.find": "Find trails",
  "x.trails": "{n} trails",
  "x.openFilters": "Open filters",
  "x.nearMe": "Trails near me",
  "x.showList": "Show list view",
  "x.showMap": "Show map view",
  "x.offline": "You're offline — showing your downloaded routes.",
  "x.loadError": "Couldn't load routes.",
  "x.retry": "Retry",
  "x.noMatch": "No routes match these filters.",
  "x.locOffNear": "Enable location access for Rumio in Settings to find trails near you.",
  "x.locError": "Location error",
  "x.locErrorBody": "Couldn't get your location. Try again.",
  "x.loops": "Loops",
  "x.following": "Authors you follow",
  // Route detail
  "d.notFound": "Route not found.",
  "d.follow": "Follow this trail",
  "d.dlOffline": "Download for offline",
  "d.dlDone": "Downloaded for offline",
  "d.distance": "Distance",
  "d.elevation": "Elevation",
  "d.duration": "Duration",
  "d.difficulty": "Difficulty",
  "d.addToList": "Add to list",
  "d.waypoints": "Waypoints ({n})",
  "d.conditions": "Trail conditions",
  "d.reviews": "Reviews ({n})",
  "d.comments": "Comments ({n})",
  "d.addComment": "Add a comment…",
  "d.loginComment": "Log in to comment",
  "d.like": "Like this route",
  "d.unlike": "Unlike this route",
  // Filters + profile
  "f.title": "Filters",
  "f.reset": "Reset",
  "f.close": "Close filters",
  "f.activity": "Activity",
  "f.distance": "Distance",
  "f.gain": "Elevation gain",
  "f.difficulty": "Difficulty",
  "f.features": "Trail features",
  "f.rating": "Minimum rating",
  "f.sort": "Sort by",
  "f.onlyFollowed": "Only authors you follow",
  "f.timeOfYear": "Time of year",
  "f.showResults": "Show results",
  "f.showN": "Show {n} {unit}",
  "f.trail": "trail",
  "f.trails": "trails",
  "f.activeN": "{n} filters",
  "p.login": "Log in",
  "p.yourRoutes": "Your Routes",
  "p.lists": "Lists",
  "p.planned": "Planned",
  "p.edit": "Edit",
  "p.saved": "Saved routes",
  "p.logout": "Log out",
  "p.noRoutes": "No routes yet.",
  "p.planFirst": "Plan your first route",
  "p.planFirstSub": "Create your personalized route safely",
  "p.planRoute": "Plan Route",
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
  "nav.offRoute": "Fuera de ruta — a {d} del camino",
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
  "set.language": "Idioma",
  "set.langAuto": "Automático",
  "set.units": "Unidades",
  "set.metric": "Métrico (km, m)",
  "set.imperial": "Imperial (mi, ft)",
  "set.voice": "Avisos por voz al seguir una ruta",
  "set.voiceHint": "Desactivados por defecto. La vibración siempre está activa.",
  "set.theme": "Tema",
  "set.themeAuto": "Automático (como el sistema)",
  "set.themeLight": "Claro",
  "set.themeDark": "Oscuro",
  "set.themeHint": "Se aplica la próxima vez que abras la app.",
  "r.permission": "Hace falta permiso",
  "r.permissionBody": "Para grabar una ruta se necesita acceso a la ubicación.",
  "r.locOff": "La ubicación está desactivada",
  "r.locOffBody": "Activa el acceso a la ubicación de Rumio en Ajustes para grabar una ruta.",
  "r.notNow": "Ahora no",
  "r.openSettings": "Abrir ajustes",
  "r.bgOff": "Ubicación en segundo plano desactivada",
  "r.bgOffBody": "Para un seguimiento preciso con el móvil bloqueado o en el bolsillo, permite la ubicación “Todo el tiempo” en Ajustes. La grabación continuará mientras la app esté abierta.",
  "r.continue": "Continuar",
  "r.gpsFail": "No se pudo iniciar el GPS",
  "r.gpsFailBody": "El seguimiento de ubicación no está disponible ahora. Inténtalo de nuevo.",
  "r.noFix": "Aún no hay posición",
  "r.noFixBody": "Espera a tener señal GPS antes de marcar un punto.",
  "r.notEnough": "Datos insuficientes",
  "r.notEnoughBody": "Graba al menos unos segundos de movimiento.",
  "r.tooShort": "Ruta demasiado corta",
  "r.tooShortBody": "Sigue grabando: una ruta necesita al menos {m} m para poder guardarse.",
  "r.titleRequired": "Falta el título",
  "r.titleRequiredBody": "Ponle un título a tu ruta.",
  "r.uploadFailed": "No se pudo subir",
  "r.restored": "Se recuperó tu última grabación. Termínala y súbela abajo.",
  "r.shareLive": "Compartir ubicación en directo",
  "r.shareLiveHint": "Tus amigos pueden seguir tu actividad en un mapa en directo.",
  "r.start": "Empezar a grabar",
  "r.orPlan": "O planifica una ruta en el mapa",
  "r.orImport": "O importa un archivo GPX",
  "r.shareLink": "Compartir enlace en directo",
  "r.upload": "Subir ruta",
  "r.discard": "Descartar",
  "r.wpTitle": "Nombre del punto",
  "r.cancel": "Cancelar",
  "r.save": "Guardar",
  "r.selectActivity": "Elige una actividad",
  "r.routeTitle": "Título de la ruta",
  "r.mapUnavailable": "Vista previa del mapa no disponible: la grabación sigue funcionando.",
  "r.wpNote": "{n} punto(s) se guardarán con esta ruta.",
  "tab.explore": "Explorar",
  "tab.feed": "Comunidad",
  "tab.record": "Grabar",
  "tab.challenges": "Retos",
  "tab.profile": "Perfil",
  "x.find": "Buscar rutas",
  "x.trails": "{n} rutas",
  "x.openFilters": "Abrir filtros",
  "x.nearMe": "Rutas cerca de mí",
  "x.showList": "Ver lista",
  "x.showMap": "Ver mapa",
  "x.offline": "Sin conexión: se muestran tus rutas descargadas.",
  "x.loadError": "No se pudieron cargar las rutas.",
  "x.retry": "Reintentar",
  "x.noMatch": "Ninguna ruta coincide con estos filtros.",
  "x.locOffNear": "Activa el acceso a la ubicación de Rumio en Ajustes para encontrar rutas cerca de ti.",
  "x.locError": "Error de ubicación",
  "x.locErrorBody": "No se pudo obtener tu ubicación. Inténtalo de nuevo.",
  "x.loops": "Circulares",
  "x.following": "Autores que sigues",
  "d.notFound": "No se encontró la ruta.",
  "d.follow": "Seguir esta ruta",
  "d.dlOffline": "Descargar para usar sin conexión",
  "d.dlDone": "Descargada para uso sin conexión",
  "d.distance": "Distancia",
  "d.elevation": "Desnivel",
  "d.duration": "Duración",
  "d.difficulty": "Dificultad",
  "d.addToList": "Añadir a lista",
  "d.waypoints": "Puntos de interés ({n})",
  "d.conditions": "Estado del camino",
  "d.reviews": "Valoraciones ({n})",
  "d.comments": "Comentarios ({n})",
  "d.addComment": "Añade un comentario…",
  "d.loginComment": "Inicia sesión para comentar",
  "d.like": "Me gusta esta ruta",
  "d.unlike": "Quitar me gusta",
  "f.title": "Filtros",
  "f.reset": "Restablecer",
  "f.close": "Cerrar filtros",
  "f.activity": "Actividad",
  "f.distance": "Distancia",
  "f.gain": "Desnivel positivo",
  "f.difficulty": "Dificultad",
  "f.features": "Características del camino",
  "f.rating": "Valoración mínima",
  "f.sort": "Ordenar por",
  "f.onlyFollowed": "Solo autores que sigues",
  "f.timeOfYear": "Época del año",
  "f.showResults": "Ver resultados",
  "f.showN": "Ver {n} {unit}",
  "f.trail": "ruta",
  "f.trails": "rutas",
  "f.activeN": "{n} filtros",
  "p.login": "Iniciar sesión",
  "p.yourRoutes": "Tus rutas",
  "p.lists": "Listas",
  "p.planned": "Planificadas",
  "p.edit": "Editar",
  "p.saved": "Rutas guardadas",
  "p.logout": "Cerrar sesión",
  "p.noRoutes": "Aún no tienes rutas.",
  "p.planFirst": "Planifica tu primera ruta",
  "p.planFirstSub": "Crea tu ruta personalizada con seguridad",
  "p.planRoute": "Planificar ruta",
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
  // Unit changes re-render the same screens (every formatted number changes).
  const offUnits = subscribeUnits(cb);
  return () => {
    listeners.delete(cb);
    offUnits();
  };
}

// A primitive snapshot that changes whenever the language or units change.
function snapshot(): string {
  return `${current}|${getUnits()}`;
}

/** Look up `key` in the current language (English as the fallback). */
export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = dictionaries[current][key] ?? en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  }
  return s;
}

/** Subscribes a component to language/unit changes; returns the active language. */
export function useLang(): Lang {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return current;
}

/**
 * A label table whose values follow the active language. Each key is a getter,
 * so existing code (`LABELS[key]`, `Object.entries(LABELS)`) keeps working and
 * always reads the current language.
 */
export function localized<K extends string>(
  en: Record<K, string>,
  es: Record<K, string>,
): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const k of Object.keys(en) as K[]) {
    Object.defineProperty(out, k, {
      enumerable: true,
      get: () => (current === "es" ? es[k] : en[k]),
    });
  }
  return out;
}

/** `{ value, label }` where `label` follows the active language. */
export function option<V>(value: V, en: string, es: string): { value: V; label: string } {
  return {
    value,
    get label() {
      return current === "es" ? es : en;
    },
  };
}
