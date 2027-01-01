import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { StarsDisplay } from "@/components/Stars";
import { dogCardBadge } from "@/lib/dogFilters";
import { getPrefs } from "@/lib/prefs";
import { formatDistance, formatElevation, formatRouteTime } from "@/lib/format";
import { t, useLang, tx } from "@/lib/i18n";
import { provinceLabel, regionLabel } from "@/lib/regions";
import { authorLine, displayTitle } from "@/lib/routeText";
import { colors, difficultyColor, radius, shadows, spacing } from "@/lib/theme";
import {
  ACTIVITY_ICONS,
  ACTIVITY_LABELS,
  DIFFICULTY_LABELS,
  type RouteListItem,
} from "@/lib/types";


export function RouteCard({
  route,
  distanceFromMeKm,
  trip,
}: {
  route: RouteListItem;
  /** Straight-line distance from the user to the route start, when known. */
  distanceFromMeKm?: number | null;
  /** Driving time there (``estimated`` without Google) and when it fits. */
  trip?: { driveMin: number; estimated: boolean; advice: string; today: boolean; worth?: "ok" | "far" | "short" } | null;
}) {
  useLang();
  const region = provinceLabel(route.province) || regionLabel(route.region);
  const activityIcon = ACTIVITY_ICONS[route.activity_type] ?? "navigate-outline";
  const activityLabel = ACTIVITY_LABELS[route.activity_type] ?? route.activity_type;
  const difficultyLabel = DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty;
  const diffColor = difficultyColor(route.difficulty);
  const dogs = getPrefs().dogs > 0 ? dogCardBadge(route.dogs) : null;

  return (
    <Link href={`/route/${route.id}`} asChild>
      <Pressable
        style={styles.card}
        accessibilityRole="link"
        accessibilityLabel={`${route.title}, ${activityLabel}, ${formatDistance(
          route.distance_km
        )}, ${difficultyLabel}`}
      >
        <View style={styles.thumb}>
          {route.thumbnail ? (
            <Image source={{ uri: route.thumbnail }} style={styles.thumbImg} contentFit="cover" />
          ) : (
            <Ionicons name="map-outline" size={40} color={colors.icon} />
          )}

          {/* Activity pill — top-left over the map thumbnail */}
          <View style={styles.activityPill}>
            <Ionicons name={activityIcon} size={13} color={colors.white} />
            <Text style={styles.activityText}>{activityLabel}</Text>
          </View>

          {/* Difficulty pill — top-right */}
          <View style={styles.difficultyPill}>
            <View style={[styles.dot, { backgroundColor: diffColor }]} />
            <Text style={[styles.difficultyText, { color: diffColor }]}>
              {difficultyLabel}
            </Text>
          </View>
        </View>

        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={2}>
            {displayTitle(route.title)}
          </Text>
          <View style={styles.authorRow}>
            <Text style={styles.author} numberOfLines={1}>
              {authorLine(route.user)}
              {region ? ` · ${region}` : ""}
              {distanceFromMeKm != null
                ? ` · ${t("card.away", { km: formatDistance(distanceFromMeKm) })}`
                : ""}
            </Text>
            {route.rating_avg != null && (
              <StarsDisplay value={route.rating_avg} count={route.rating_count} size={12} />
            )}
          </View>

          {trip ? (
            <View style={styles.tripRow}>
              <Ionicons name="car-outline" size={14} color={colors.text} />
              <Text style={styles.drive}>
                {tx(
                  `${trip.estimated ? "~" : ""}${formatDriveTime(trip.driveMin)} by car`,
                  `${trip.estimated ? "~" : ""}${formatDriveTime(trip.driveMin)} en coche`,
                )}
              </Text>
            </View>
          ) : null}
          {trip ? (
            <View style={styles.tripRow}>
              <Ionicons
                name={
                  trip.worth && trip.worth !== "ok"
                    ? "alert-circle-outline"
                    : trip.today
                      ? "sunny-outline"
                      : "calendar-outline"
                }
                size={13}
                color={trip.worth && trip.worth !== "ok" ? colors.diffModerate : trip.today ? colors.primary : colors.textMuted}
              />
              <Text
                style={[styles.trip, trip.today && styles.tripToday, trip.worth && trip.worth !== "ok" && styles.tripWarn]}
                numberOfLines={2}
              >
                {trip.advice}
              </Text>
            </View>
          ) : null}

          {dogs ? (
            <Text style={[styles.dogs, dogs.good && styles.dogsGood]} numberOfLines={1}>
              {dogs.text}
            </Text>
          ) : null}

          {/* Metrics strip */}
          <View style={styles.metrics}>
            <Metric icon="navigate-outline" value={formatDistance(route.distance_km)} label={tx("Distance", "Distancia")} />
            <View style={styles.metricDivider} />
            <Metric icon="trending-up-outline" value={formatElevation(route.elevation_gain_m)} label={tx("Climb", "Desnivel")} />
            <View style={styles.metricDivider} />
            <Metric icon="time-outline" value={formatRouteTime(route)} label={tx("Time", "Tiempo")} />
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

function Metric({
  icon,
  value,
  label,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
}) {
  return (
    <View style={styles.metric}>
      <Ionicons name={icon} size={15} color={colors.primary} />
      <Text style={styles.metricValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

/** "45 min", "2 h 50 min" for the drive. */
export function formatDriveTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

const styles = StyleSheet.create({
  tripRow: { flexDirection: "row", alignItems: "flex-start", gap: 5, marginTop: 4 },
  drive: { fontSize: 13, fontWeight: "700", color: colors.text },
  trip: { flex: 1, fontSize: 12, color: colors.textMuted, lineHeight: 16 },
  tripWarn: { color: colors.diffModerate, fontWeight: "600" },
  tripToday: { color: colors.primary, fontWeight: "600" },
  dogs: { fontSize: 12, fontWeight: "700", color: colors.textMuted, marginTop: 2 },
  dogsGood: { color: colors.primary },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
    marginBottom: spacing.lg,
    ...shadows.card,
  },
  thumb: {
    height: 160,
    backgroundColor: colors.thumb,
    alignItems: "center",
    justifyContent: "center",
  },
  thumbImg: { width: "100%", height: "100%" },
  activityPill: {
    position: "absolute",
    top: spacing.md,
    left: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: "rgba(17,24,39,0.72)",
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  activityText: { color: colors.white, fontSize: 12, fontWeight: "700" },
  difficultyPill: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  dot: { width: 7, height: 7, borderRadius: radius.pill },
  difficultyText: { fontSize: 12, fontWeight: "700" },
  body: { padding: spacing.lg, gap: spacing.sm },
  title: { fontSize: 16, fontWeight: "700", color: colors.text, lineHeight: 21 },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  author: { fontSize: 13, color: colors.textMuted, flexShrink: 1 },
  metrics: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: spacing.xs,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  metric: { flex: 1, alignItems: "center", gap: 2 },
  metricValue: { fontSize: 14, fontWeight: "800", color: colors.text },
  metricLabel: { fontSize: 11, color: colors.textFaint },
  metricDivider: { width: 1, alignSelf: "stretch", backgroundColor: colors.border },
});
