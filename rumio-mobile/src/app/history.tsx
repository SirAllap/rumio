import { displayTitle } from "@/lib/routeText";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View, Pressable } from "react-native";

import { EmptyState, LoadingState } from "@/components/ui";
import { getUserCompleted, peek } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDistance, formatDuration, formatElevation } from "@/lib/format";
import { groupByMonth, personalRecords, recentMonthlyKm, totalsOf, walkedOn } from "@/lib/history";
import { t, useLang, tx } from "@/lib/i18n";
import { colors, radius, spacing } from "@/lib/theme";
import type { RouteListItem } from "@/lib/types";

const MAX_PAGES = 20; // safety cap: ~hundreds of routes is plenty for a history

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

export default function HistoryScreen() {
  const lang = useLang();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  // First page from last time, so the screen isn't empty while it reloads.
  const [routes, setRoutes] = useState<RouteListItem[] | null>(() =>
    user ? (peek(() => getUserCompleted(user.username, 1))?.results ?? null) : null,
  );
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const reqId = useRef(0);

  const load = useCallback(async (username: string) => {
    const id = ++reqId.current;
    try {
      const all: RouteListItem[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const d = await getUserCompleted(username, page);
        all.push(...d.results);
        if (!d.next) break;
      }
      if (id !== reqId.current) return;
      setRoutes(all);
      setError(false);
    } catch {
      if (id === reqId.current) setError(true);
    } finally {
      if (id === reqId.current) setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (user) void load(user.username);
    }, [user, load]),
  );

  const groups = useMemo(() => groupByMonth(routes ?? [], lang), [routes, lang]);
  const totals = useMemo(() => totalsOf(routes ?? []), [routes]);
  const records = useMemo(() => personalRecords(routes ?? []), [routes]);
  const months = useMemo(() => recentMonthlyKm(groups, 6, new Date(), lang), [groups, lang]);
  const maxKm = Math.max(1, ...months.map((m) => m.km));

  if (authLoading || (!routes && !error)) return <LoadingState />;
  if (!user) return null;

  if (routes && routes.length === 0) {
    return <EmptyState icon="time-outline" title={t("hist.title")} subtitle={t("hist.empty")} />;
  }

  const open = (id: number) => router.push(`/route/${id}`);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load(user.username);
          }}
        />
      }
    >
      {error && !routes && <Text style={styles.error}>{t("hist.loadError")}</Text>}

      <View style={styles.statsRow}>
        <Stat label={t("hist.routes")} value={String(totals.count)} />
        <Stat label={t("hist.distance")} value={formatDistance(totals.km)} />
        <Stat label={t("hist.climb")} value={formatElevation(totals.climbM)} />
        <Stat label={t("hist.time")} value={formatDuration(totals.minutes)} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t("hist.lastMonths")}</Text>
        <View style={styles.chart}>
          {months.map((m) => (
            <View key={m.key} style={styles.barCol}>
              <Text style={styles.barKm}>{m.km > 0 ? Math.round(m.km) : ""}</Text>
              <View style={[styles.bar, { height: Math.max(3, (m.km / maxKm) * 80) }]} />
              <Text style={styles.barLabel}>{m.label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t("hist.records")}</Text>
        {records.longest && (
          <RecordRow
            icon="resize-outline"
            label={t("hist.longest")}
            value={formatDistance(records.longest.distance_km)}
            title={records.longest.title}
            onPress={() => open(records.longest!.id)}
          />
        )}
        {records.mostClimb && (
          <RecordRow
            icon="trending-up-outline"
            label={t("hist.mostClimb")}
            value={`+${formatElevation(records.mostClimb.elevation_gain_m)}`}
            title={records.mostClimb.title}
            onPress={() => open(records.mostClimb!.id)}
          />
        )}
        {records.longestTime && (
          <RecordRow
            icon="time-outline"
            label={t("hist.longestTime")}
            value={formatDuration(records.longestTime.duration_min)}
            title={records.longestTime.title}
            onPress={() => open(records.longestTime!.id)}
          />
        )}
      </View>

      {groups.map((g) => (
        <View key={g.key} style={styles.group}>
          <View style={styles.groupHeader}>
            <Text style={styles.groupTitle}>{g.label}</Text>
            <Text style={styles.groupTotals}>
              {g.count} {g.count === 1 ? tx("route", "ruta") : tx("routes", "rutas")} · {formatDistance(g.km)}{g.climbM > 0 ? ` · +${formatElevation(g.climbM)}` : ""}
            </Text>
          </View>
          {g.routes.map((r) => (
            <Pressable key={r.id} style={styles.row} onPress={() => open(r.id)} accessibilityRole="button">
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle} numberOfLines={2}>{displayTitle(r.title)}</Text>
                <Text style={styles.rowSub}>
                  {new Date(walkedOn(r)).toLocaleDateString(lang === "en" ? "en-GB" : "es-ES")} ·{" "}
                  {formatDistance(r.distance_km)}{r.elevation_gain_m > 0 ? ` · +${formatElevation(r.elevation_gain_m)}` : ""}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
            </Pressable>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

function RecordRow({
  icon,
  label,
  value,
  title,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  value: string;
  title: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.recordRow} onPress={onPress} accessibilityRole="button">
      <Ionicons name={icon} size={20} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <Text style={styles.recordLabel}>{label}</Text>
        <Text style={styles.recordTitle} numberOfLines={2}>{title}</Text>
      </View>
      <Text style={styles.recordValue}>{value}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, gap: spacing.lg, paddingBottom: spacing.xxl },
  error: { color: "#b91c1c", textAlign: "center" },
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  stat: {
    flexGrow: 1,
    width: "46%",
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    padding: spacing.md,
  },
  statLabel: { fontSize: 13, color: "#746a5e" },
  statValue: { fontSize: 20, fontWeight: "800", color: colors.text },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
  chart: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", height: 120 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 2 },
  bar: { width: "55%", backgroundColor: colors.primary, borderRadius: 4 },
  barKm: { fontSize: 12, color: "#423c35", fontVariant: ["tabular-nums"] },
  barLabel: { fontSize: 12, color: "#746a5e" },
  recordRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: 6 },
  recordLabel: { fontSize: 13, color: "#746a5e" },
  recordTitle: { fontSize: 14, color: colors.text, fontWeight: "600" },
  recordValue: { fontSize: 16, fontWeight: "800", color: colors.primary },
  group: { gap: 2 },
  groupHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingVertical: 6 },
  groupTitle: { fontSize: 16, fontWeight: "800", color: colors.text, textTransform: "capitalize" },
  groupTotals: { fontSize: 13, color: "#746a5e" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.white,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    padding: spacing.md,
    marginBottom: 6,
  },
  rowTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  rowSub: { fontSize: 13, color: "#746a5e", marginTop: 2 },
});
