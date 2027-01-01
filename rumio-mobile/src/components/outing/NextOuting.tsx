import { displayTitle } from "@/lib/routeText";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { tx } from "@/lib/i18n";
import { daysUntil, type Outing } from "@/lib/outings";
import { dayName, weatherLine } from "@/lib/pickForDay";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";
import { useDays } from "@/lib/useRoutePool";

export function whenText(o: Pick<Outing, "date" | "time">, now: Date): string {
  const n = daysUntil(o.date, now);
  const hour = o.time.replace(/^0/, "");
  const day = n > 1 ? `${dayName(o.date, now)} ${Number(o.date.slice(8))}` : dayName(o.date, now);
  return tx(`${day} at ${hour}`, `${day} a las ${hour}`);
}

/** A planned day out: what, when, and the weather it'll have. */
export function NextOuting({ outing, now, compact }: { outing: Outing; now: Date; /** On the route's own page: no need to name it again. */ compact?: boolean }) {
  const router = useRouter();
  const c = outing.route.start_point?.coordinates;
  const f = useDays(c ? { latitude: c[1], longitude: c[0] } : null)?.find((d) => d.date === outing.date);
  const w = f ? weatherLine(f) : null;
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
      onPress={() => router.push(`/outing/${outing.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${tx("Planned outing", "Salida planeada")}: ${outing.route.title}, ${whenText(outing, now)}`}
    >
      {outing.route.thumbnail && !compact ? <Image key={outing.route.id} recyclingKey={String(outing.route.id)} source={{ uri: outing.route.thumbnail }} style={styles.img} contentFit="cover" /> : null}
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.row}>
          <Ionicons name="calendar" size={15} color={getBrandText()} />
          <Text style={styles.when}>{whenText(outing, now)}</Text>
        </View>
        {compact ? null : (
          <Text style={styles.title} numberOfLines={2}>
            {displayTitle(outing.route.title)}
          </Text>
        )}
        {w ? (
          <View style={styles.row}>
            <Ionicons name={w.icon as keyof typeof Ionicons.glyphMap} size={15} color={w.tone === "warn" ? colors.diffHard : colors.textMuted} />
            <Text style={[styles.sub, w.tone === "warn" && { color: colors.diffHard, fontWeight: "600" }]}>{w.text}</Text>
          </View>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: spacing.lg, padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong },
  img: { width: 72, height: 72, borderRadius: radius.md },
  when: { fontSize: 15, fontWeight: "700", color: "#8e3a1f" },
  title: { fontSize: 17, fontWeight: "800", color: colors.text, lineHeight: 21 },
  row: { flexDirection: "row", alignItems: "center", gap: 5 },
  sub: { fontSize: 14, color: colors.textMuted },
});
