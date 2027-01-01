import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { InfoRow } from "@/components/InfoRow";
import { useOffline } from "@/lib/connectivity";
import { clock, type DayPlan } from "@/lib/dayPlan";
import type { LatLng } from "@/lib/gpx";
import { tx } from "@/lib/i18n";
import { cachedTrailInfo, trailInfo, type TrailInfo, type TrailPoi } from "@/lib/trailPois";
import { colors, getBrandText, spacing } from "@/lib/theme";

/** What the day plan needs to know about a route. */
export interface PlanRoute {
  id: string | number;
  name: string;
  track: LatLng[];
  /** [km, m] of one way. */
  profile: [number, number][];
  /** Minutes one way, stops included. */
  oneWayMin: number;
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

/** The stops on the way and what the timetable means. When you leave, start and finish is said above it. */
export function DayPlanSection({ plan }: { plan: DayPlan }) {
  // Clock time at each stop, counting the ones before it.
  const rows = plan.stops.map((stop, i) => ({
    stop,
    at: new Date(plan.start.getTime() + (stop.atWalkMin + plan.stops.slice(0, i).reduce((n, s) => n + s.minutes, 0)) * 60_000),
  }));
  return (
    <View style={styles.wrap}>
      {rows.map(({ at, stop }) => (
        <InfoRow
          key={`${stop.kind}-${stop.atWalkMin}`}
          icon={stop.kind === "lunch" ? "restaurant-outline" : "nutrition-outline"}
          title={
            `${clock(at)} · ` +
            (stop.kind === "lunch" ? tx(`Lunch, ${stop.minutes} min`, `Comida, ${stop.minutes} min`) : tx(`Snack, ${stop.minutes} min`, `Tentempié, ${stop.minutes} min`))
          }
          sub={
            tx(`At ${km(stop.km)}`, `En el ${km(stop.km)}`) +
            (stop.returning ? tx(" on the way back", " a la vuelta") : "") +
            (stop.poi ? `, ${poiText(stop.poi)}` : "")
          }
        />
      ))}
      {plan.notes.map((n) => (
        <View key={n.kind} style={styles.note}>
          <Ionicons
            name={n.level === "info" ? "information-circle-outline" : "alert-circle-outline"}
            size={22}
            color={n.level === "info" ? getBrandText() : colors.diffHard}
          />
          <Text style={styles.noteText}>{tx(n.en, n.es)}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  note: { flexDirection: "row", gap: spacing.lg, paddingVertical: 6 },
  noteText: { flex: 1, fontSize: 15, lineHeight: 21, color: colors.text },
});
