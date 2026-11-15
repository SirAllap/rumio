import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, LoadingState } from "@/components/ui";
import { classifyKind } from "@/lib/activityStats";
import { getRoute, getWaypoints } from "@/lib/api";
import { formatDistance, formatDuration, formatElevation } from "@/lib/format";
import { t, useLang } from "@/lib/i18n";
import { estimateMinutes, latestDeparture, sunsetUtc } from "@/lib/navigation";
import { getOfflineRoute, isRouteOffline, saveRouteOffline } from "@/lib/offline";
import { getPrefs, updatePrefs } from "@/lib/prefs";
import { colors, radius, spacing } from "@/lib/theme";
import type { RouteDetail } from "@/lib/types";
import { type CurrentWeather, getWeather, weatherDescription, weatherIcon } from "@/lib/weather";

function hhmm(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * "Before you go": daylight left, weather at the start, direction, offline copy
 * and alert options, then one button to start following. Everything here is
 * optional — the defaults are what most hikers want.
 */
export default function StartRouteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  useLang();

  const [route, setRoute] = useState<RouteDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [weather, setWeather] = useState<CurrentWeather | null>(null);
  const [dir, setDir] = useState<"fwd" | "rev">("fwd");
  const [offline, setOffline] = useState(() => isRouteOffline(id));
  const [saving, setSaving] = useState(false);
  const [voice, setVoice] = useState(getPrefs().voice);
  const [record, setRecord] = useState(getPrefs().recordWhileFollowing);

  useEffect(() => {
    let alive = true;
    getRoute(id)
      .catch(async () => (await getOfflineRoute(id))?.route ?? Promise.reject())
      .then((r) => {
        if (!alive) return;
        setRoute(r);
        const [lng, lat] = r.path.coordinates[0] ?? [];
        if (lat != null) getWeather(lat, lng).then((w) => alive && setWeather(w));
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [id]);

  const info = useMemo(() => {
    if (!route) return null;
    const pts = route.path.coordinates.map(([lng, lat]) => ({ latitude: lat, longitude: lng }));
    const minutes =
      route.duration_min > 0
        ? route.duration_min
        : estimateMinutes(route.distance_km, route.elevation_gain_m);
    const start = pts[0];
    const sunset = start ? sunsetUtc(start.latitude, start.longitude, new Date()) : null;
    const latest = latestDeparture(sunset, minutes);
    const now = Date.now();
    const finishAt = new Date(now + minutes * 60000);
    const enoughLight = sunset ? finishAt.getTime() <= sunset.getTime() - 15 * 60000 : true;
    return { kind: classifyKind(pts), minutes, sunset, latest, enoughLight, finishAt };
  }, [route]);

  if (failed) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("prep.loadFail")}</Text>
        <Button title={t("nav.exit.short")} variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }
  if (!route || !info) return <LoadingState />;

  const downloadNow = async () => {
    setSaving(true);
    try {
      const wps = await getWaypoints(id).catch(() => []);
      await saveRouteOffline(route, wps);
      setOffline(isRouteOffline(id));
    } finally {
      setSaving(false);
    }
  };

  const start = () => {
    updatePrefs({ voice, recordWhileFollowing: record });
    router.replace(`/route/${id}/navigate?dir=${dir}`);
  };

  const kindLabel =
    info.kind === "loop"
      ? t("map.kind.loop")
      : info.kind === "out_and_back"
        ? t("map.kind.out_and_back")
        : info.kind === "point_to_point"
          ? t("map.kind.point_to_point")
          : "";

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen options={{ title: t("prep.title") }} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 110 }]}>
        <Text style={styles.title}>{route.title}</Text>
        <Text style={styles.muted}>
          {[
            formatDistance(route.distance_km),
            kindLabel,
            `+${formatElevation(route.elevation_gain_m)}`,
            `≈ ${formatDuration(info.minutes)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>

        {/* Daylight */}
        <View style={[styles.card, info.enoughLight ? styles.good : styles.warn]}>
          <Ionicons
            name={info.enoughLight ? "sunny" : "moon"}
            size={22}
            color={info.enoughLight ? colors.primary : "#b45309"}
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>
              {info.sunset
                ? info.enoughLight
                  ? t("prep.light.ok", { h: hhmm(new Date(info.sunset.getTime() - 15 * 60000)) })
                  : t("prep.light.late", { h: hhmm(info.sunset) })
                : t("prep.light.unknown")}
            </Text>
            {info.latest && (
              <Text style={styles.cardSub}>
                {t("prep.light.latest", { h: hhmm(info.latest), eta: hhmm(info.finishAt) })}
              </Text>
            )}
          </View>
        </View>

        {/* Weather */}
        {weather && (
          <View style={styles.card}>
            <Ionicons
              name={weatherIcon(weather.weathercode) as keyof typeof Ionicons.glyphMap}
              size={22}
              color={colors.text}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>
                {Math.round(weather.temperature)} °C · {weatherDescription(weather.weathercode)}
              </Text>
              <Text style={styles.cardSub}>
                {t("prep.wind", { v: Math.round(weather.windspeed) })}
              </Text>
            </View>
          </View>
        )}

        {/* Direction */}
        <Text style={styles.section}>{t("prep.direction")}</Text>
        <View style={styles.seg}>
          {(["fwd", "rev"] as const).map((d) => (
            <Pressable
              key={d}
              onPress={() => setDir(d)}
              style={[styles.segItem, dir === d && styles.segOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: dir === d }}
            >
              <Text style={[styles.segText, dir === d && styles.segTextOn]}>
                {d === "fwd" ? t("prep.dir.fwd") : t("prep.dir.rev")}
              </Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.hint}>{t("prep.dir.hint")}</Text>

        {/* Options */}
        <Text style={styles.section}>{t("prep.options")}</Text>
        <View style={styles.list}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{t("prep.offline")}</Text>
              <Text style={styles.hint}>
                {offline ? t("prep.offline.done") : t("prep.offline.hint")}
              </Text>
            </View>
            {offline ? (
              <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
            ) : (
              <Button title={t("prep.offline.do")} variant="secondary" loading={saving} onPress={downloadNow} />
            )}
          </View>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{t("set.recordFollow")}</Text>
              <Text style={styles.hint}>{t("set.recordFollowHint")}</Text>
            </View>
            <Switch value={record} onValueChange={setRecord} trackColor={{ true: "#15803d" }} />
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { flex: 1 }]}>{t("set.voice")}</Text>
            <Switch value={voice} onValueChange={setVoice} trackColor={{ true: "#15803d" }} />
          </View>
          <Pressable style={styles.row} onPress={() => router.push("/settings")} accessibilityRole="button">
            <Text style={[styles.rowLabel, { flex: 1 }]}>{t("prep.moreSettings")}</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Button title={t("prep.start")} icon="navigate" size="lg" fullWidth onPress={start} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.xxl },
  title: { fontSize: 22, fontWeight: "800", color: colors.text },
  muted: { color: colors.textMuted },
  card: {
    flexDirection: "row",
    gap: spacing.md,
    alignItems: "center",
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  good: { backgroundColor: colors.primarySurfaceFaint, borderColor: colors.primaryBorder },
  warn: { backgroundColor: "#fef3c7", borderColor: "#fde68a" },
  cardTitle: { fontSize: 15, fontWeight: "700", color: colors.text },
  cardSub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  section: { fontSize: 13, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", marginTop: spacing.md },
  seg: { flexDirection: "row", borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: "hidden" },
  segItem: { flex: 1, paddingVertical: 10, alignItems: "center", backgroundColor: colors.surface },
  segOn: { backgroundColor: colors.primary },
  segText: { fontWeight: "700", color: colors.text },
  segTextOn: { color: colors.white },
  hint: { fontSize: 12, color: colors.textMuted },
  list: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surface, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  rowLabel: { fontSize: 15, color: colors.text, fontWeight: "600" },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: 12,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
