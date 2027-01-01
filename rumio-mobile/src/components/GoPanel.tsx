import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { NextOuting } from "@/components/outing/NextOuting";
import { formatDuration } from "@/lib/format";
import { tx } from "@/lib/i18n";
import { upcoming, useOutings } from "@/lib/outings";
import { dayName, nextDays, weatherLine } from "@/lib/pickForDay";
import { getPrefs } from "@/lib/prefs";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";
import type { RouteDetail } from "@/lib/types";
import { driveFor } from "@/lib/useDriveTimes";
import { useDays, usePos } from "@/lib/useRoutePool";
import { type DayForecast, weatherScore } from "@/lib/weekend";

/** The best of the next days for walking there; today only while there's time. */
export function bestDay(days: DayForecast[] | undefined, now: Date): DayForecast | null {
  const range = nextDays(now, 7).slice(now.getHours() >= 12 ? 1 : 0);
  let best: DayForecast | null = null;
  for (const d of days ?? []) {
    if (range.includes(d.date) && (!best || weatherScore(d) > weatherScore(best))) best = d;
  }
  return best;
}

/**
 * "Can we go, and when?": what would stop you (dogs, permit), how far it is
 * and the best day this week. If it's already planned, the outing.
 */
export function GoPanel({ route, onPlan }: { route: RouteDetail; onPlan: (day?: string) => void }) {
  const [now] = useState(() => new Date());
  const { pos } = usePos();
  const c = route.start_point?.coordinates;
  const days = useDays(c ? { latitude: c[1], longitude: c[0] } : null);
  const outing = upcoming(useOutings(), now).find((o) => o.route.id === route.id);
  const withDogs = getPrefs().dogs > 0;
  const ban = route.dogs?.official_ban;
  const noDogs = !!route.dogs?.banned && (withDogs || !!ban);
  const permit = route.guide && "facts" in route.guide ? route.guide.facts?.permit : undefined;
  const needsPermit = !!permit && !/^(no|sin)\b/i.test(permit.trim());
  const drive = pos ? driveFor(pos, route) : null;
  const best = bestDay(days, now);
  const w = best ? weatherLine(best) : null;

  return (
    <View style={styles.wrap}>
      {noDogs ? (
        <View style={styles.stop} accessibilityRole="alert">
          <Ionicons name="ban" size={22} color={colors.diffHard} />
          <View style={{ flex: 1 }}>
            <Text style={styles.stopTitle}>{tx("Dogs aren't allowed, not even on a leash", "Perros prohibidos, tampoco atados")}</Text>
            {ban ? <Text style={styles.stopSub}>{tx(`${ban.trail}. ${ban.source}`, `${ban.trail}. ${ban.source}`)}</Text> : null}
          </View>
        </View>
      ) : null}
      {needsPermit ? <Line icon="document-text-outline" text={permit!} strong /> : null}
      {drive ? <Line icon="car-outline" text={tx(`${formatDuration(drive.min)} by car from here`, `${formatDuration(drive.min)} en coche desde aquí`)} /> : null}
      {outing ? (
        <NextOuting outing={outing} now={now} />
      ) : best && w ? (
        <Pressable onPress={() => onPlan(best.date)} style={({ pressed }) => [styles.best, pressed && { opacity: 0.7 }]} accessibilityRole="button">
          <Ionicons name={w.icon as keyof typeof Ionicons.glyphMap} size={22} color={getBrandText()} />
          <Text style={styles.bestText}>
            {tx("Best day this week: ", "Mejor día esta semana: ")}
            <Text style={styles.bold}>
              {dayName(best.date, now).toLowerCase()} {Number(best.date.slice(8))}
            </Text>
            . {w.text}
          </Text>
          <Text style={styles.link}>{tx("Plan", "Planear")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Line({ icon, text, strong }: { icon: keyof typeof Ionicons.glyphMap; text: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Ionicons name={icon} size={19} color={getBrandText()} />
      <Text style={[styles.lineText, strong && styles.bold]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, marginTop: spacing.xl },
  stop: { flexDirection: "row", gap: 10, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.diffHard, backgroundColor: colors.surface },
  stopTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  stopSub: { fontSize: 13, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
  line: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  lineText: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.text },
  best: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingHorizontal: spacing.lg, paddingVertical: 8, borderRadius: radius.lg, backgroundColor: colors.primarySurface },
  bestText: { flex: 1, fontSize: 15, lineHeight: 20, color: colors.text },
  bold: { fontWeight: "800" },
  link: { fontSize: 15, fontWeight: "800", color: colors.primary },
});
