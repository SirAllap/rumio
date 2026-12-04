import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ElevationProfile } from "@/components/ElevationProfile";
import { computeActivityStats } from "@/lib/activityStats";
import { formatClock, formatDistance, formatElevation, formatSpeed } from "@/lib/format";
import type { TrackPoint } from "@/lib/gpx";
import { t, useLang } from "@/lib/i18n";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

/** "How did it go?" card shown right after a recording is stopped. */
export function RecordingSummary({
  points,
  elapsedS,
}: {
  points: TrackPoint[];
  /** Active recording time (pauses excluded), from the recorder's clock. */
  elapsedS: number;
}) {
  useLang();
  const s = useMemo(() => computeActivityStats(points), [points]);
  const fastest = useMemo(
    () => s.splits.reduce((m, x) => Math.min(m, x.seconds), Infinity),
    [s.splits],
  );

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Ionicons name="checkmark-circle" size={22} color="#bf4e2a" />
        <Text style={styles.title}>{t("sum.title")}</Text>
      </View>

      {s.kind !== "" && (
        <View style={styles.chip}>
          <Ionicons
            name={
              s.kind === "loop"
                ? "refresh"
                : s.kind === "out_and_back"
                  ? "swap-horizontal"
                  : "arrow-forward"
            }
            size={14}
            color="#8e3a1f"
          />
          <Text style={styles.chipText}>
            {t(`sum.kind.${s.kind}`)}
            {s.kind === "out_and_back"
              ? ` · ${t("sum.turnAt", { km: (s.turnDistanceM / 1000).toFixed(1) })}`
              : ""}
          </Text>
        </View>
      )}

      <View style={styles.grid}>
        <Stat label={t("sum.distance")} value={formatDistance(s.distanceM / 1000)} />
        <Stat label={t("sum.time")} value={formatClock(elapsedS)} />
        <Stat label={t("sum.moving")} value={formatClock(s.movingS)} />
        <Stat label={t("sum.avgSpeed")} value={formatSpeed(s.avgSpeedKmh)} />
        <Stat label={t("sum.ascent")} value={`+${formatElevation(s.ascentM)}`} />
        <Stat label={t("sum.descent")} value={`−${formatElevation(s.descentM)}`} />
      </View>

      {s.maxAltM != null && (
        <Text style={styles.sub}>
          {t("sum.highest")}: {formatElevation(s.maxAltM)}
        </Text>
      )}

      {s.profile.length > 1 ? (
        <View>
          <Text style={styles.section}>{t("sum.profile")}</Text>
          <ElevationProfile profile={s.profile} />
        </View>
      ) : (
        <Text style={styles.sub}>{t("sum.noAltitude")}</Text>
      )}

      {s.splits.length > 0 && (
        <View style={styles.splits}>
          <Text style={styles.section}>{t("sum.splits")}</Text>
          {s.splits.slice(0, 30).map((sp) => (
            <View key={sp.km} style={styles.splitRow}>
              <Text style={styles.splitKm}>{sp.km}</Text>
              <View style={styles.barTrack}>
                <View
                  // Longer bar = faster kilometre.
                  style={[
                    styles.bar,
                    { width: `${Math.round(Math.max(12, (fastest / sp.seconds) * 100))}%` },
                  ]}
                />
              </View>
              <Text style={styles.splitTime}>{formatClock(sp.seconds)}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    padding: 14,
    gap: 10,
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 18, fontWeight: "800", color: "#22201d" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: "#f8e4d9",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: { color: "#8e3a1f", fontWeight: "700", fontSize: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stat: {
    width: "31%",
    flexGrow: 1,
    backgroundColor: "#f3ede4",
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    padding: 8,
  },
  statLabel: { fontSize: 10, color: "#746a5e", textTransform: "uppercase", letterSpacing: 0.5 },
  statValue: { fontSize: 16, fontWeight: "800", color: "#22201d", fontVariant: ["tabular-nums"] },
  sub: { fontSize: 12, color: "#746a5e" },
  section: { fontSize: 12, fontWeight: "700", color: "#423c35", marginBottom: 2 },
  splits: { gap: 4 },
  splitRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  splitKm: { width: 22, fontSize: 11, color: "#746a5e", textAlign: "right", fontVariant: ["tabular-nums"] },
  barTrack: { flex: 1, height: 8 },
  bar: { height: 8, backgroundColor: "#bf4e2a", borderRadius: 4 },
  splitTime: { width: 46, fontSize: 11, color: "#423c35", fontVariant: ["tabular-nums"] },
});
