import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { type ActiveNav, loadActiveNav } from "@/lib/activeNav";
import { formatDistance, formatDuration } from "@/lib/format";
import { tx, useLang } from "@/lib/i18n";
import { sunsetUtc } from "@/lib/navigation";
import { listOfflineRoutes } from "@/lib/offline";
import { listAllPending } from "@/lib/pendingPhotos";
import { colors, radius, spacing } from "@/lib/theme";
import type { RouteListItem } from "@/lib/types";
import { type CurrentWeather, getWeather, weatherDescription, weatherIcon } from "@/lib/weather";

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/**
 * "Today" on Explore: a walk to continue, the weather and daylight where you
 * are, photos waiting to upload, and your downloaded routes one tap away
 * (they open without signal).
 */
export function TodayCard() {
  useLang();
  const router = useRouter();
  const [active, setActive] = useState<ActiveNav | null>(null);
  const [weather, setWeather] = useState<CurrentWeather | null>(null);
  const [sunset, setSunset] = useState<Date | null>(null);
  const [downloads, setDownloads] = useState<RouteListItem[]>([]);
  const [pending, setPending] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      void loadActiveNav().then((a) => alive && setActive(a));
      void listOfflineRoutes()
        .then((d) => alive && setDownloads(d))
        .catch(() => undefined);
      void listAllPending().then((l) => alive && setPending(l.length));
      void (async () => {
        // Last known position only: instant, no GPS wait, no permission prompt.
        const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
        if (perm?.status !== "granted") return;
        const pos = await Location.getLastKnownPositionAsync().catch(() => null);
        if (!pos || !alive) return;
        const { latitude, longitude } = pos.coords;
        setSunset(sunsetUtc(latitude, longitude, new Date()));
        const w = await getWeather(latitude, longitude);
        if (alive) setWeather(w);
      })();
      return () => {
        alive = false;
      };
    }, []),
  );

  const now = Date.now();
  const lightLeftMin = sunset ? Math.round((sunset.getTime() - now) / 60000) : null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>{tx("Today", "Hoy")}</Text>

      {active && (
        <Pressable
          style={[styles.card, styles.active]}
          onPress={() => router.push(`/route/${active.routeId}/navigate`)}
          accessibilityRole="button"
        >
          <Ionicons name="play-circle" size={28} color="#b45309" />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{tx("Route in progress", "Ruta en curso")}</Text>
            <Text style={styles.cardSub} numberOfLines={1}>
              {active.title} · {formatDistance(active.movedM / 1000)} · {tx("tap to continue", "toca para continuar")}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      )}

      {weather && (
        <View style={styles.card}>
          <Ionicons name={weatherIcon(weather.weathercode) as keyof typeof Ionicons.glyphMap} size={26} color={colors.text} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>
              {Math.round(weather.temperature)} °C · {weatherDescription(weather.weathercode)}
            </Text>
            {sunset && lightLeftMin != null && (
              <Text style={styles.cardSub}>
                {lightLeftMin > 0
                  ? tx(
                      `Daylight until ${hhmm(sunset)} — ${formatDuration(lightLeftMin)} left for a walk`,
                      `Luz hasta las ${hhmm(sunset)}: te quedan ${formatDuration(lightLeftMin)} para andar`,
                    )
                  : tx(`The sun set at ${hhmm(sunset)}`, `El sol se puso a las ${hhmm(sunset)}`)}
              </Text>
            )}
          </View>
        </View>
      )}

      <Pressable style={[styles.card, styles.weekend]} onPress={() => router.push("/weekend")} accessibilityRole="button">
        <Ionicons name="calendar" size={24} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>{tx("Weekend plan", "Plan del finde")}</Text>
          <Text style={styles.cardSub}>
            {tx("Best routes for Saturday and Sunday, by the forecast", "Las mejores rutas para el sábado y el domingo según el tiempo")}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>

      {pending > 0 && (
        <Pressable style={styles.card} onPress={() => router.push("/pending-photos")} accessibilityRole="button">
          <Ionicons name="images-outline" size={24} color={colors.primary} />
          <Text style={[styles.cardTitle, { flex: 1 }]}>
            {tx(`${pending} photo(s) waiting to upload`, `${pending} foto(s) pendientes de subir`)}
          </Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      )}

      {downloads.length > 0 && (
        <>
          <Text style={styles.sub}>{tx("On your phone (work without signal)", "En tu móvil (funcionan sin cobertura)")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {downloads.map((r) => (
              <Pressable
                key={r.id}
                style={styles.mini}
                onPress={() => router.push(`/route/${r.id}`)}
                accessibilityRole="button"
              >
                <Ionicons name="cloud-done-outline" size={16} color={colors.primary} />
                <Text style={styles.miniTitle} numberOfLines={2}>
                  {r.title}
                </Text>
                <Text style={styles.miniSub}>{formatDistance(r.distance_km)}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.sm },
  heading: { fontSize: 18, fontWeight: "800", color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted, fontWeight: "600", marginTop: 4 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  active: { backgroundColor: "#fef3c7", borderColor: "#fde68a" },
  weekend: { backgroundColor: colors.primarySurfaceFaint, borderColor: colors.primaryBorder },
  cardTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  cardSub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  mini: {
    width: 150,
    padding: spacing.md,
    gap: 4,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  miniTitle: { fontSize: 13, fontWeight: "700", color: colors.text },
  miniSub: { fontSize: 12, color: colors.textMuted },
});
