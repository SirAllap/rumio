import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { Chip } from "@/components/ui";
import { useOffline } from "@/lib/connectivity";
import { clock, type DayPlan, type PlanStop } from "@/lib/dayPlan";
import { formatDuration } from "@/lib/format";
import type { LatLng } from "@/lib/gpx";
import { tx } from "@/lib/i18n";
import { upcoming, useOutings } from "@/lib/outings";
import { cancelPlanAlerts, hasPlanAlerts, schedulePlanAlerts } from "@/lib/planAlerts";
import { leaveAt, PLACES_ENABLED, READY_MIN } from "@/lib/places";
import { cachedTrailInfo, trailInfo, type TrailInfo, type TrailPoi } from "@/lib/trailPois";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";

/** What the day plan needs to know about a route. */
export interface PlanRoute {
  id: string | number;
  name: string;
  track: LatLng[];
  /** [km, m] of one way. */
  profile: [number, number][];
  /** Walking minutes one way, without long stops. */
  oneWayWalkMin: number;
  /** A linear route you could walk back the same way. */
  linear: boolean;
  /** Start with "there and back" on (route type "ida y vuelta"). */
  outAndBackDefault: boolean;
}

/** What's along the route (OSM), cached for a month; undefined while loading, null if it failed. */
export function useTrailInfo(route?: { id: string | number; track: LatLng[] }): TrailInfo | null | undefined {
  const id = route?.id;
  const [info, setInfo] = useState<{ id: string | number; info: TrailInfo } | null>(null);
  const [failed, setFailed] = useState<string | number | null>(null);
  const offline = useOffline();
  useEffect(() => {
    if (id == null || !route || route.track.length < 2 || offline) return;
    let alive = true;
    trailInfo(id, route.track)
      .then((r) => alive && setInfo({ id, info: r }))
      .catch(() => alive && setFailed(id));
    return () => {
      alive = false;
    };
    // The track only changes with the route id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, offline]);
  if (id == null) return undefined;
  const got = info?.id === id ? info.info : cachedTrailInfo(id);
  return got ?? (failed === id ? null : undefined);
}

const POI_LABEL: Record<TrailPoi["kind"], [string, string]> = {
  water: ["Water", "Fuente"],
  viewpoint: ["Viewpoint", "Mirador"],
  waterfall: ["Waterfall", "Cascada"],
  picnic: ["Picnic spot", "Merendero"],
  shelter: ["Shelter", "Refugio"],
  peak: ["Summit", "Cima"],
};

export function poiText(p: TrailPoi): string {
  const [en, es] = POI_LABEL[p.kind];
  const kind = p.kind === "water" && p.potable === false ? tx("Water (not drinkable)", "Agua (no potable)") : tx(en, es);
  return p.name && p.name.toLowerCase() !== kind.toLowerCase() ? `${kind}: ${p.name}` : kind;
}

const km = (n: number) => tx(`km ${n.toFixed(1)}`, `km ${n.toFixed(1).replace(".", ",")}`);

/**
 * The day, step by step: leave home, start walking, snack/lunch stops with a
 * view or water, finish; what that means (sunset, lunch); then "what now" and
 * reminders.
 */
export function DayPlanSection({
  plan,
  route,
  outAndBack,
  setOutAndBack,
  startPt,
  endPt,
  outing,
}: {
  plan: DayPlan;
  route: PlanRoute;
  outAndBack: boolean;
  setOutAndBack: (v: boolean) => void;
  startPt: { lat: number; lng: number };
  endPt: { lat: number; lng: number };
  /** On an outing's page, which already shows when to leave and owns the reminders. */
  outing?: { leave?: Date };
}) {
  // Planned as an outing: the outing sets the reminders, not this card.
  const outings = useOutings();
  const owned = !!outing || upcoming(outings, new Date()).some((o) => String(o.route.id) === String(route.id));
  const [leave, setLeave] = useState<Date | undefined>();
  const [alerts, setAlerts] = useState<"none" | "busy" | "set" | "denied">(() => (hasPlanAlerts(route.id) ? "set" : "none"));
  const [alertsFor, setAlertsFor] = useState<number | null>(null);

  // Rows: clock time at each step, counting the stops before it.
  const rows: { at: Date; stop?: PlanStop }[] = [];
  let before = 0;
  for (const s of plan.stops) {
    rows.push({ at: new Date(plan.start.getTime() + (s.atWalkMin + before) * 60_000), stop: s });
    before += s.minutes;
  }
  const stale = alerts === "set" && alertsFor != null && alertsFor !== plan.end.getTime();

  const setReminders = async () => {
    setAlerts("busy");
    try {
      const r = await schedulePlanAlerts({ routeId: route.id, routeName: route.name, plan, end: endPt, leave });
      setAlerts(r ? "set" : r === null ? "denied" : "none");
      setAlertsFor(plan.end.getTime());
    } catch {
      setAlerts("none");
    }
  };

  return (
    <View style={styles.wrap}>
      {route.linear && (
        <View style={styles.chips}>
          <Chip
            label={tx("There and back", "Ida y vuelta")}
            selected={outAndBack}
            onPress={() => setOutAndBack(!outAndBack)}
            accessibilityLabel={tx("Walk back the same way", "Volver por el mismo camino")}
          />
        </View>
      )}

      {outing ? null : <Departure startPt={startPt} start={plan.start} onLeave={setLeave} />}

      <View style={styles.timeline}>
        {outing?.leave ? <Row time={clock(outing.leave)} icon="car-outline" text={tx("Leave home", "Salís de casa")} /> : null}
        <Row time={clock(plan.start)} icon="walk-outline" text={tx("Start walking", "Empezáis a andar")} />
        {rows.map(({ at, stop }) => (
          <Row
            key={`${stop!.kind}-${stop!.atWalkMin}`}
            time={clock(at)}
            icon={stop!.kind === "lunch" ? "restaurant-outline" : "nutrition-outline"}
            text={
              (stop!.kind === "lunch"
                ? tx(`Lunch (${stop!.minutes} min)`, `Comida (${stop!.minutes} min)`)
                : tx(`Snack (${stop!.minutes} min)`, `Tentempié (${stop!.minutes} min)`)) +
              ` · ${km(stop!.km)}${stop!.returning ? tx(" (way back)", " (a la vuelta)") : ""}`
            }
            sub={stop!.poi ? poiText(stop!.poi) : tx("Find a spot in the shade", "Busca un sitio a la sombra")}
          />
        ))}
        <Row
          time={clock(plan.end)}
          icon="flag-outline"
          text={tx("You finish", "Termináis")}
          sub={
            plan.stopMin > 0
              ? tx(
                  `${formatDuration(plan.walkMin)} walking + ${formatDuration(plan.stopMin)} of stops`,
                  `${formatDuration(plan.walkMin)} andando + ${formatDuration(plan.stopMin)} de paradas`,
                )
              : tx(`${formatDuration(plan.walkMin)} walking`, `${formatDuration(plan.walkMin)} andando`)
          }
          last
        />
      </View>

      {plan.notes.map((n) => (
        <Text key={n.kind} style={[styles.note, n.level !== "info" && { color: n.level === "danger" ? "#dc2626" : "#b45309" }]}>
          {n.level === "info" ? "ℹ️ " : "⚠️ "}
          {tx(n.en, n.es)}
        </Text>
      ))}

      <View style={styles.actions}>
        {PLACES_ENABLED && (
          <Pressable
            style={styles.action}
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/after-route",
                params: { lat: String(endPt.lat), lng: String(endPt.lng), at: String(plan.end.getTime()), name: route.name },
              })
            }
          >
            <Ionicons name="restaurant-outline" size={16} color={colors.primary} />
            <Text style={styles.actionText}>
              {tx(`What's open at ${clock(plan.end)}`, `Qué hay abierto a las ${clock(plan.end)}`)}
            </Text>
          </Pressable>
        )}
        {owned ? null : (
        <Pressable
          style={[styles.action, alerts === "set" && !stale && styles.actionOn]}
          accessibilityRole="button"
          disabled={alerts === "busy"}
          onPress={() => {
            if (alerts === "set" && !stale) {
              void cancelPlanAlerts(route.id).then(() => setAlerts("none"));
            } else void setReminders();
          }}
        >
          {alerts === "busy" ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons
              name={alerts === "set" && !stale ? "notifications" : "notifications-outline"}
              size={16}
              color={alerts === "set" && !stale ? "#fff" : colors.primary}
            />
          )}
          <Text style={[styles.actionText, alerts === "set" && !stale && { color: "#fff" }]}>
            {alerts === "set" && !stale
              ? tx("Reminders on", "Avisos puestos")
              : stale
                ? tx("Update reminders", "Actualizar avisos")
                : tx("Remind me", "Avísame")}
          </Text>
        </Pressable>
        )}
      </View>
      {owned ? null : (
      <Text style={styles.hint}>
        {alerts === "denied"
          ? tx("Notifications are off for Rumio: turn them on in Android settings.", "Las notificaciones de Rumio están desactivadas: actívalas en los ajustes de Android.")
          : tx(
              "Reminders: the evening before at 20:00 (when to leave, lunch) and when you finish (the best place open).",
              "Avisos: la víspera a las 20:00 (a qué hora salir, la comida) y al terminar (el mejor sitio abierto).",
            )}
      </Text>
      )}
    </View>
  );
}

function Row({
  time,
  icon,
  text,
  sub,
  last,
}: {
  time: string;
  icon: keyof typeof Ionicons.glyphMap;
  text: string;
  sub?: string;
  last?: boolean;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.time}>{time}</Text>
      <View style={styles.dotCol}>
        <View style={styles.dot}><Ionicons name={icon} size={14} color={getBrandText()} /></View>
        {!last && <View style={styles.line} />}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : spacing.md }}>
        <Text style={styles.rowText}>{text}</Text>
        {sub ? <Text style={styles.rowSub}>{sub}</Text> : null}
      </View>
    </View>
  );
}

/**
 * "🚗 Sal a las 7:20 desde donde estás": drive with the traffic Google predicts
 * for that hour, plus a few minutes to get ready. Uses your last known position.
 */
function Departure({
  startPt,
  start,
  onLeave,
}: {
  startPt: { lat: number; lng: number };
  start: Date;
  onLeave: (d: Date | undefined) => void;
}) {
  const offline = useOffline();
  const [perm, setPerm] = useState<"unknown" | "granted" | "denied">("unknown");
  const [res, setRes] = useState<{ key: string; leave: Date; min: number; predicted: boolean; past: boolean } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [ask, setAsk] = useState(0);
  const key = `${start.getTime()}|${startPt.lat},${startPt.lng}`;

  useEffect(() => {
    if (!PLACES_ENABLED) return;
    let alive = true;
    void (async () => {
      const p = await Location.getForegroundPermissionsAsync().catch(() => null);
      let granted = p?.status === "granted";
      if (!granted && ask > 0) granted = (await Location.requestForegroundPermissionsAsync().catch(() => null))?.status === "granted";
      if (!alive) return;
      setPerm(granted ? "granted" : "denied");
      if (!granted || offline) return;
      try {
        const pos =
          (await Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 }).catch(() => null)) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        const r = await leaveAt({ lat: pos.coords.latitude, lng: pos.coords.longitude }, startPt, start);
        if (!alive) return;
        setRes({ key, leave: r.leave, min: r.drive.min, predicted: r.predicted, past: r.leave.getTime() < Date.now() });
        onLeave(r.leave);
      } catch {
        if (alive) setFailed(key);
      }
    })();
    return () => {
      alive = false;
    };
    // onLeave is a state setter; key covers start and startPt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, offline, ask]);

  if (!PLACES_ENABLED) return null;
  if (perm === "denied") {
    return (
      <Pressable style={styles.depart} onPress={() => setAsk((n) => n + 1)} accessibilityRole="button">
        <Text style={styles.departText}>🚗 {tx("When should I leave? (uses your location)", "¿A qué hora salgo? (usa tu ubicación)")}</Text>
      </Pressable>
    );
  }
  const r = res?.key === key ? res : null;
  if (!r) {
    if (failed === key || offline) return null;
    return (
      <View style={styles.depart}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text style={styles.departSub}>{tx("Working out when to leave…", "Calculando a qué hora salir…")}</Text>
      </View>
    );
  }
  const past = r.past;
  return (
    <View style={styles.departBox}>
      <Text style={styles.departText}>
        🚗{" "}
        {past
          ? tx(`You should have left at ${clock(r.leave)}`, `Tendrías que haber salido a las ${clock(r.leave)}`)
          : tx(`Leave at ${clock(r.leave)} from where you are`, `Sal a las ${clock(r.leave)} desde donde estás`)}
      </Text>
      <Text style={styles.departSub}>
        {r.predicted
          ? tx(
              `${formatDuration(r.min)} driving with the traffic expected then, + ${READY_MIN} min to park and get ready.`,
              `${formatDuration(r.min)} en coche con el tráfico previsto a esa hora, + ${READY_MIN} min para aparcar y prepararte.`,
            )
          : tx(
              `${formatDuration(r.min)} driving with today's traffic, + ${READY_MIN} min to get ready.`,
              `${formatDuration(r.min)} en coche con el tráfico de ahora, + ${READY_MIN} min para prepararte.`,
            )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  chips: { flexDirection: "row", gap: spacing.sm },
  timeline: { marginTop: spacing.sm },
  row: { flexDirection: "row", gap: spacing.md, minHeight: 44 },
  time: { width: 46, fontSize: 15, lineHeight: 24, fontWeight: "800", color: colors.text, textAlign: "right" },
  dotCol: { alignItems: "center", width: 24 },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.primaryBorder, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 2 },
  rowText: { fontSize: 15, lineHeight: 24, fontWeight: "700", color: colors.text },
  rowSub: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
  note: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  action: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primaryBorder },
  actionOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  actionText: { color: colors.primary, fontWeight: "700", fontSize: 13 },
  hint: { fontSize: 13, color: colors.textFaint },
  depart: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  departBox: { gap: 2 },
  departText: { fontSize: 14, fontWeight: "700", color: colors.text },
  departSub: { fontSize: 12, color: colors.textMuted },
});
