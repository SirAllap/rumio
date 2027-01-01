import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { PlanRoute } from "@/components/DayPlanCard";
import { useDogVerdict } from "@/components/DogsOnRoute";
import { whenText } from "@/components/outing/NextOuting";
import { tx } from "@/lib/i18n";
import type { Outing } from "@/lib/outings";
import { dayName, weatherLine } from "@/lib/pickForDay";
import { getPrefs } from "@/lib/prefs";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";
import type { RouteDetail } from "@/lib/types";
import { useDays } from "@/lib/useRoutePool";
import { bestDay } from "@/lib/weekend";

type Icon = keyof typeof Ionicons.glyphMap;

/**
 * "Can we go, and when?": what would stop you (dogs, permit) and the plan. The
 * plan itself (time, steps, backpack) lives on the outing's page and nowhere
 * else: here it's one line that opens it or, without one, the best day to go.
 */
export function GoPanel({ route, planRoute, outing, onPlan }: { route: RouteDetail; planRoute?: PlanRoute; outing?: Outing; onPlan: (day?: string) => void }) {
  const router = useRouter();
  const [now] = useState(() => new Date());
  const c = route.start_point?.coordinates;
  const days = useDays(c ? { latitude: c[1], longitude: c[0] } : null);
  const withDogs = getPrefs().dogs > 0;
  const ban = route.dogs?.official_ban;
  const noDogs = !!route.dogs?.banned && (withDogs || !!ban);
  const verdict = useDogVerdict(planRoute, route.distance_km);
  const permit = route.guide && "facts" in route.guide ? route.guide.facts?.permit : undefined;
  const needsPermit = !!permit && !/^(no|sin)\b/i.test(permit.trim());
  const day = outing ? days?.find((d) => d.date === outing.date) : bestDay(days, now);
  const w = day ? weatherLine(day) : null;

  return (
    <View style={styles.wrap}>
      {noDogs ? (
        <View style={styles.stop} accessibilityRole="alert">
          <Ionicons name="ban" size={22} color={colors.diffHard} />
          <View style={{ flex: 1 }}>
            <Text style={styles.stopTitle}>{tx("Dogs aren't allowed, not even on a leash", "Perros prohibidos, tampoco atados")}</Text>
            {ban ? <Text style={styles.stopSub}>{`${ban.trail}. ${ban.source}`}</Text> : null}
          </View>
        </View>
      ) : null}
      {needsPermit ? <Line icon="document-text-outline" text={permit!} /> : null}
      {!noDogs && verdict ? <Line icon="paw-outline" text={verdict} /> : null}
      {outing ? (
        <Plan
          icon="calendar"
          title={tx(`Planned: ${whenText(outing, now).toLowerCase()}`, `Planeada: ${whenText(outing, now).toLowerCase()}`)}
          sub={w?.text}
          onPress={() => router.push(`/outing/${outing.id}`)}
        />
      ) : day && w ? (
        <Plan
          icon={w.icon as Icon}
          title={tx(`Best day: ${dayName(day.date, now).toLowerCase()} ${Number(day.date.slice(8))}`, `Mejor día: ${dayName(day.date, now).toLowerCase()} ${Number(day.date.slice(8))}`)}
          sub={w.text}
          onPress={() => onPlan(day.date)}
        />
      ) : null}
    </View>
  );
}

function Line({ icon, text }: { icon: Icon; text: string }) {
  return (
    <View style={styles.line}>
      <Ionicons name={icon} size={20} color={getBrandText()} />
      <Text style={styles.lineText}>{text}</Text>
    </View>
  );
}

function Plan({ icon, title, sub, onPress }: { icon: Icon; title: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.plan, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <Ionicons name={icon} size={24} color={getBrandText()} />
      <View style={{ flex: 1 }}>
        <Text style={styles.planTitle}>{title}</Text>
        {sub ? <Text style={styles.planSub}>{sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, marginTop: 18 },
  stop: { flexDirection: "row", gap: 10, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.diffHard, backgroundColor: colors.surface },
  stopTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  stopSub: { fontSize: 14, color: colors.textMuted, marginTop: 2, lineHeight: 19 },
  line: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  lineText: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.text },
  plan: { flexDirection: "row", alignItems: "center", gap: spacing.lg, minHeight: 64, paddingHorizontal: spacing.lg, paddingVertical: 10, borderRadius: radius.lg, backgroundColor: colors.primarySurface },
  planTitle: { fontSize: 16, lineHeight: 21, fontWeight: "800", color: colors.text },
  planSub: { fontSize: 14, color: colors.textMuted, marginTop: 1 },
});
