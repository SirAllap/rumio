import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Badge } from "@/components/ui";
import { StarsDisplay } from "@/components/Stars";
import { formatDistance, formatDuration, formatElevation } from "@/lib/format";
import { colors, radius, shadows, spacing } from "@/lib/theme";
import { DIFFICULTY_LABELS, type RouteListItem } from "@/lib/types";

export function RouteCard({ route }: { route: RouteListItem }) {
  return (
    <Link href={`/route/${route.id}`} asChild>
      <Pressable
        style={styles.card}
        accessibilityRole="link"
        accessibilityLabel={`${route.title}, ${formatDistance(
          route.distance_km
        )}, ${DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty}`}
      >
        <View style={styles.thumb}>
          {route.thumbnail ? (
            <Image source={{ uri: route.thumbnail }} style={styles.thumbImg} contentFit="cover" />
          ) : (
            <Ionicons name="map-outline" size={36} color={colors.icon} />
          )}
        </View>
        <View style={styles.body}>
          <Badge label={DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty} />
          <Text style={styles.title} numberOfLines={1}>
            {route.title}
          </Text>
          <View style={styles.authorRow}>
            <Text style={styles.author}>by {route.user}</Text>
            {route.rating_avg != null && (
              <StarsDisplay value={route.rating_avg} count={route.rating_count} size={12} />
            )}
          </View>
          <View style={styles.stats}>
            <Text style={styles.stat}>
              <Ionicons name="navigate-outline" size={13} /> {formatDistance(route.distance_km)}
            </Text>
            <Text style={styles.stat}>
              <Ionicons name="trending-up-outline" size={13} /> {formatElevation(route.elevation_gain_m)}
            </Text>
            <Text style={styles.stat}>
              <Ionicons name="time-outline" size={13} /> {formatDuration(route.duration_min)}
            </Text>
          </View>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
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
    height: 140,
    backgroundColor: colors.thumb,
    alignItems: "center",
    justifyContent: "center",
  },
  thumbImg: { width: "100%", height: "100%" },
  body: { padding: spacing.lg, gap: spacing.xs },
  title: { fontSize: 16, fontWeight: "700", color: colors.text },
  author: { fontSize: 12, color: colors.textMuted },
  authorRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  stats: { flexDirection: "row", gap: 14, marginTop: spacing.xs },
  stat: { fontSize: 13, color: colors.textMuted },
});
