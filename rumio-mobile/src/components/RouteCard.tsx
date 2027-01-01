import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { routeFacts } from "@/components/RouteRow";
import { StarsDisplay } from "@/components/Stars";
import { dogCardBadge } from "@/lib/dogFilters";
import { getPrefs } from "@/lib/prefs";
import { formatDistance, formatDuration } from "@/lib/format";
import { t, tx, useLang } from "@/lib/i18n";
import { provinceLabel, regionLabel } from "@/lib/regions";
import { displayTitle } from "@/lib/routeText";
import { colors, difficultyColor, getBrandText, radius, shadows, spacing } from "@/lib/theme";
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

          {/* Nearly everything is a hike: only say what it is when it isn't. */}
          {route.activity_type !== "hiking" ? (
            <View style={styles.activityPill}>
              <Ionicons name={activityIcon} size={13} color={colors.white} />
              <Text style={styles.activityText}>{activityLabel}</Text>
            </View>
          ) : null}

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
          <Text style={styles.facts}>{routeFacts(route)}</Text>
          {trip || dogs || region || route.rating_avg != null ? (
            <View style={styles.reasons}>
              {trip ? (
                <Fact
                  icon="car-outline"
                  text={tx(`${trip.estimated ? "~" : ""}${formatDriveTime(trip.driveMin)} by car`, `${trip.estimated ? "~" : ""}${formatDriveTime(trip.driveMin)} en coche`)}
                />
              ) : distanceFromMeKm != null ? (
                <Fact icon="navigate-outline" text={t("card.away", { km: formatDistance(distanceFromMeKm) })} />
              ) : null}
              {region ? <Fact icon="location-outline" text={region} /> : null}
              {dogs ? <Fact icon={dogs.icon} text={dogs.text} warn={dogs.icon === "ban-outline"} /> : null}
              {route.rating_avg != null ? <StarsDisplay value={route.rating_avg} count={route.rating_count} size={12} /> : null}
            </View>
          ) : null}
          {/* Only when it says something about this route: going today, or not worth the drive. */}
          {trip && (trip.today || (trip.worth && trip.worth !== "ok")) ? (
            <Text style={[styles.trip, trip.today ? styles.tripToday : styles.tripWarn]}>{trip.advice}</Text>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

function Fact({ icon, text, warn }: { icon: keyof typeof Ionicons.glyphMap; text: string; warn?: boolean }) {
  return (
    <View style={styles.reason}>
      <Ionicons name={icon} size={16} color={warn ? colors.diffHard : getBrandText()} />
      <Text style={[styles.reasonText, warn && { color: colors.diffHard }]}>{text}</Text>
    </View>
  );
}

/** "45 min", "2 h 50 min" for the drive. */
export const formatDriveTime = formatDuration;

const styles = StyleSheet.create({
  reasons: { flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 },
  reason: { flexDirection: "row", alignItems: "center", gap: 5 },
  reasonText: { fontSize: 14, fontWeight: "600", color: colors.text },
  trip: { fontSize: 13, lineHeight: 18 },
  tripWarn: { color: colors.diffModerate, fontWeight: "600" },
  tripToday: { color: colors.primary, fontWeight: "600" },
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
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  dot: { width: 7, height: 7, borderRadius: radius.pill },
  difficultyText: { fontSize: 12, fontWeight: "700" },
  body: { padding: spacing.lg, gap: spacing.sm },
  facts: { fontSize: 15, fontWeight: "600", color: colors.text },
  title: { fontSize: 18, fontWeight: "800", color: colors.text, lineHeight: 23 },
});
