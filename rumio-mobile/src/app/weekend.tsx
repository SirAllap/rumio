import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Location from "expo-location";
import { Stack, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";

import { EmptyState } from "@/components/ui";
import { listRoutes } from "@/lib/api";
import { formatDriveTime } from "@/components/RouteCard";
import { getPrefs } from "@/lib/prefs";
import { reachKm, worthFrom } from "@/lib/useDriveTimes";
import { formatDistance, formatElevation, formatRouteTime } from "@/lib/format";
import { tx, useLang } from "@/lib/i18n";
import { colors, radius, spacing } from "@/lib/theme";
import { REGION_LABELS } from "@/lib/regions";
import type { RouteListItem } from "@/lib/types";
import { weatherDescription, weatherEmoji } from "@/lib/weather";
import { type DayForecast, fetchWeekendForecasts, rankForWeekend, verdict, weekendDates } from "@/lib/weekend";

type Ranked = { route: RouteListItem; best: DayForecast; weather: number; score: number };

const DAY_ES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DAY_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const dayName = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  const w = new Date(y, m - 1, d).getDay();
  return tx(DAY_EN[w], DAY_ES[w]);
};

const VERDICT: Record<string, { en: string; es: string; color: string }> = {
  perfect: { en: "Perfect day", es: "Día perfecto", color: "#bf4e2a" },
  good: { en: "Good day", es: "Buen día", color: "#65a30d" },
  fair: { en: "So-so", es: "Regular", color: "#d97706" },
  bad: { en: "Bad weather", es: "Mal tiempo", color: "#dc2626" },
};

/**
 * Plan the weekend: routes near you (or across Andalucía) ranked by the
 * forecast at their start on Saturday and Sunday, plus their rating.
 */
export default function WeekendScreen() {
  useLang();
  const router = useRouter();
  const [items, setItems] = useState<Ranked[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [where, setWhere] = useState<string>("");
  const [sat, sun] = weekendDates();

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      // Near you when we know where you are (no GPS wait), else Andalucía.
      let near: string | undefined;
      const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (perm?.status === "granted") {
        const pos = await Location.getLastKnownPositionAsync().catch(() => null);
        if (pos) near = `${pos.coords.longitude},${pos.coords.latitude}`;
      }
      const max = getPrefs().maxDriveMin;
      const filters = near
        ? { near, radius_km: reachKm(max), ordering: "rating" }
        : { search: "Andalucía", ordering: "rating" };
      setWhere(
        near
          ? tx(`up to ${formatDriveTime(max)} by car, when the drive is worth it`, `hasta ${formatDriveTime(max)} en coche, y si el viaje compensa`)
          : "Andalucía",
      );
      const [p1, p2] = await Promise.all([
        listRoutes({ ...filters, page: 1 }),
        listRoutes({ ...filters, page: 2 }).catch(() => ({ results: [] as RouteListItem[] })),
      ]);
      const here = near ? { latitude: Number(near.split(",")[1]), longitude: Number(near.split(",")[0]) } : null;
      const routes = [...p1.results, ...p2.results].filter(
        (r) => r.start_point?.coordinates && worthFrom(here, r, max) === "ok",
      );
      const forecasts = await fetchWeekendForecasts(
        routes.map((r) => ({
          latitude: r.start_point!.coordinates[1],
          longitude: r.start_point!.coordinates[0],
        })),
        [sat, sun],
      );
      const ranked: Ranked[] = [];
      routes.forEach((route, i) => {
        const r = rankForWeekend(forecasts[i] ?? [], route.rating_avg);
        if (r) ranked.push({ route, ...r });
      });
      ranked.sort((a, b) => b.score - a.score);
      setItems(ranked);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [sat, sun]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: tx("Weekend plan", "Plan del finde") }} />
      <FlatList
        data={items}
        keyExtractor={(it) => String(it.route.id)}
        refreshControl={<RefreshControl refreshing={false} onRefresh={() => void load()} />}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
        ListHeaderComponent={
          <View style={{ gap: 4, marginBottom: 4 }}>
            <Text style={styles.h1}>
              {tx(`Best routes for ${dayName(sat)} ${sat.slice(8)} – ${dayName(sun)} ${sun.slice(8)}`, `Mejores rutas para el ${dayName(sat)} ${Number(sat.slice(8))} y el ${dayName(sun)} ${Number(sun.slice(8))}`)}
            </Text>
            <Text style={styles.sub}>
              {tx(
                `Ranked by the forecast at each trailhead and by rating · ${where}`,
                `Ordenadas por el tiempo previsto en el inicio de cada ruta y por su valoración · ${where}`,
              )}
            </Text>
            {loading && <ActivityIndicator style={{ marginTop: spacing.lg }} />}
          </View>
        }
        ListEmptyComponent={
          loading ? null : (
            <EmptyState
              icon={error ? "cloud-offline-outline" : "map-outline"}
              title={error ? tx("Couldn't get the forecast", "No se pudo consultar el tiempo") : tx("No routes found", "No hay rutas")}
              subtitle={error ? tx("Check your connection and pull to retry.", "Revisa la conexión y desliza para reintentar.") : undefined}
            />
          )
        }
        renderItem={({ item, index }) => {
          const v = VERDICT[verdict(item.weather)];
          const r = item.route;
          return (
            <Pressable style={styles.card} onPress={() => router.push(`/route/${r.id}`)} accessibilityRole="button">
              {r.thumbnail ? (
                <Image source={{ uri: r.thumbnail }} style={styles.thumb} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.thumbEmpty]}>
                  <Ionicons name="map-outline" size={22} color={colors.icon} />
                </View>
              )}
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={styles.name} numberOfLines={2}>
                  {index < 3 ? ["🥇", "🥈", "🥉"][index] + " " : ""}
                  {r.title}
                </Text>
                <Text style={styles.meta} numberOfLines={1}>
                  {formatDistance(r.distance_km)} · +{formatElevation(r.elevation_gain_m)} · {formatRouteTime(r)}
                  {r.region ? ` · ${REGION_LABELS[r.region] ?? r.region}` : ""}
                </Text>
                <View style={styles.dayRow}>
                  <Text style={[styles.verdict, { backgroundColor: v.color }]}>{tx(v.en, v.es)}</Text>
                  <Text style={styles.day} numberOfLines={1}>
                    {dayName(item.best.date)} {weatherEmoji(item.best.code)} {Math.round(item.best.tMax)}° ·{" "}
                    {item.best.rainProb} % {tx("rain", "lluvia")}
                  </Text>
                </View>
                <Text style={styles.small} numberOfLines={1}>
                  {weatherDescription(item.best.code)}
                  {item.best.windMax > 25 ? ` · ${tx("windy", "viento")} ${Math.round(item.best.windMax)} km/h` : ""}
                  {r.rating_avg ? ` · ★ ${r.rating_avg.toFixed(1)}` : ""}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { fontSize: 20, fontWeight: "800", color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted },
  card: {
    flexDirection: "row",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  thumb: { width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.thumb },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  name: { fontSize: 15, fontWeight: "800", color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted },
  dayRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  verdict: { color: "#fff", fontSize: 11, fontWeight: "800", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: "hidden" },
  day: { flex: 1, fontSize: 12.5, fontWeight: "700", color: colors.text },
  small: { fontSize: 12, color: colors.textMuted },
});
