import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, LoadingState } from "@/components/ui";
import { classifyKind } from "@/lib/activityStats";
import { type ActiveNav, clearActiveNav, loadActiveNav } from "@/lib/activeNav";
import { endpointName } from "@/lib/endpoints";
import { getRoute, getWaypoints } from "@/lib/api";
import { formatDistance, formatDuration, formatElevation } from "@/lib/format";
import { t, tx, useLang } from "@/lib/i18n";
import { climbTotals, latestDeparture, type Pace, recommendDirection, routeTimes, sunsetUtc } from "@/lib/navigation";
import { getOfflineRoute, isRouteOffline, saveRouteOffline } from "@/lib/offline";
import { getPrefs, updatePrefs } from "@/lib/prefs";
import { colors, radius, spacing } from "@/lib/theme";
import type { RouteDetail, Waypoint } from "@/lib/types";
import { type CurrentWeather, getRainOutlook, getWeather, weatherDescription, weatherIcon } from "@/lib/weather";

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
  const [rain, setRain] = useState<{ maxProb: number; atIso: string } | null>(null);
  const [dir, setDir] = useState<"fwd" | "rev">("fwd");
  const [offline, setOffline] = useState(() => isRouteOffline(id));
  const [saving, setSaving] = useState(false);
  const [voice, setVoice] = useState(getPrefs().voice);
  const [record, setRecord] = useState(getPrefs().recordWhileFollowing);
  const [pace, setPace] = useState<Pace>(getPrefs().pace);
  const [roundTrip, setRoundTrip] = useState(false);
  const [waypoints, setWaypoints] = useState<Waypoint[]>([]);
  const dirTouched = useRef(false);
  const [inProgress, setInProgress] = useState<ActiveNav | null>(null);
  useEffect(() => {
    void loadActiveNav().then((s) => setInProgress(s && String(s.routeId) === String(id) ? s : null));
  }, [id]);

  useEffect(() => {
    let alive = true;
    // Offline first: show the downloaded copy at once, then refresh it.
    (async () => {
      const cached = await getOfflineRoute(id);
      if (cached) return cached.route;
      const r = await getRoute(id, 10000);
      // Routes you start following are kept on the phone automatically.
      getWaypoints(id, 8000)
        .then((w) => saveRouteOffline(r, w))
        .then(() => alive && setOffline(isRouteOffline(id)))
        .catch(() => undefined);
      return r;
    })()
      .then((r) => {
        if (!alive) return;
        setRoute(r);
        const [lng, lat] = r.path.coordinates[0] ?? [];
        void (async () => {
          const cached = await getOfflineRoute(id);
          if (cached) {
            if (alive) setWaypoints(cached.waypoints);
            return;
          }
          const w = await getWaypoints(id, 8000).catch(() => []);
          if (alive) setWaypoints(w);
        })();
        if (lat != null) {
          getWeather(lat, lng).then((w) => alive && setWeather(w));
          // Rain over the next hours of walking (6 h covers most day hikes).
          getRainOutlook(lat, lng, 6).then((r) => alive && setRain(r));
        }
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [id]);

  const info = useMemo(() => {
    if (!route) return null;
    const pts = route.path.coordinates.map(([lng, lat]) => ({ latitude: lat, longitude: lng }));
    const kind = classifyKind(pts);
    const prof = route.elevation_profile ?? [];
    const climb =
      prof.length > 1
        ? climbTotals(prof)
        : { upM: route.elevation_gain_m, downM: kind === "point_to_point" ? 0 : route.elevation_gain_m };
    // Going back the same way: the climb becomes the descent and vice versa.
    const back = roundTrip && kind === "point_to_point";
    const dist = back ? route.distance_km * 2 : route.distance_km;
    const up = back ? climb.upM + climb.downM : climb.upM;
    const down = back ? climb.upM + climb.downM : climb.downM;
    const times = routeTimes(dist, up, down, pace);
    // Recorded tracks with real timestamps keep their real duration as a hint.
    const minutes = times.totalMin;
    const start = pts[0];
    const sunset = start ? sunsetUtc(start.latitude, start.longitude, new Date()) : null;
    const latest = latestDeparture(sunset, minutes);
    const finishAt = new Date(Date.now() + minutes * 60000);
    const enoughLight = sunset ? finishAt.getTime() <= sunset.getTime() - 15 * 60000 : true;
    return { kind, minutes, moving: times.movingMin, dist, up, down, sunset, latest, enoughLight, finishAt };
  }, [route, pace, roundTrip]);

  // Preselect the recommended direction until the user picks one.
  const recDir =
    route && info?.kind === "point_to_point"
      ? recommendDirection(route.elevation_profile ?? [], roundTrip)?.dir
      : undefined;
  useEffect(() => {
    if (recDir && !dirTouched.current) setDir(recDir);
  }, [recDir]);

  if (failed) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t("prep.loadFail")}</Text>
        <Button title={t("nav.exit.short")} variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }
  if (!route || !info) return <LoadingState />;

  // Name each end after a nearby point of interest ("From Ecomuseo del Agua"),
  // so the choice is obvious; A/B when the route has none there.
  const pts = route.path.coordinates;
  const toLL = (c?: [number, number]) => (c ? { latitude: c[1], longitude: c[0] } : undefined);
  const nameA = endpointName(waypoints, toLL(pts[0]));
  const nameB = endpointName(waypoints, toLL(pts[pts.length - 1]));
  const dirLabels =
    info.kind === "point_to_point"
      ? {
          fwd: nameA ? tx(`From ${nameA}`, `Desde ${nameA}`) : t("prep.dir.fwd"),
          rev: nameB ? tx(`From ${nameB}`, `Desde ${nameB}`) : t("prep.dir.rev"),
        }
      : {
          fwd: tx("As drawn", "En el sentido del trazado"),
          rev: tx("The other way round", "En sentido contrario"),
        };

  const rec =
    info.kind === "point_to_point" ? recommendDirection(route.elevation_profile ?? [], roundTrip) : null;
  const recName = rec ? (rec.dir === "fwd" ? nameA : nameB) : null;
  const lowName = rec ? (rec.upFwd > rec.upRev ? nameA : nameB) : null;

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
    // Starting afresh replaces a walk left in progress on this route.
    if (inProgress) clearActiveNav();
    updatePrefs({ voice, recordWhileFollowing: record });
    updatePrefs({ pace });
    const rt = roundTrip && info?.kind === "point_to_point" ? "&rt=1" : "";
    // Only a direction the user picked is fixed; otherwise navigation detects
    // which end they actually start from.
    const q = dirTouched.current ? `dir=${dir}` : "auto=1";
    router.replace(`/route/${id}/navigate?${q}${rt}`);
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
        {inProgress && (
          <View style={[styles.card, styles.warn]}>
            <Ionicons name="play-circle" size={24} color="#b45309" />
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={styles.cardTitle}>{tx("Route in progress", "Ruta en curso")}</Text>
              <Text style={styles.cardSub}>
                {tx(
                  `${formatDistance(inProgress.movedM / 1000)} walked · started at ${new Date(inProgress.startedAt).toTimeString().slice(0, 5)}`,
                  `${formatDistance(inProgress.movedM / 1000)} recorridos · empezaste a las ${new Date(inProgress.startedAt).toTimeString().slice(0, 5)}`,
                )}
              </Text>
              <Button
                title={tx("Continue it", "Continuarla")}
                icon="play"
                onPress={() => router.replace(`/route/${id}/navigate`)}
              />
            </View>
          </View>
        )}
        <Text style={styles.title}>{route.title}</Text>
        <Text style={styles.muted}>
          {[formatDistance(info.dist), kindLabel, `+${formatElevation(info.up)}`, `−${formatElevation(info.down)}`]
            .filter(Boolean)
            .join(" · ")}
        </Text>

        {/* Time */}
        <View style={styles.card}>
          <Ionicons name="time-outline" size={22} color={colors.text} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>
              {tx(`≈ ${formatDuration(info.minutes)} with breaks`, `≈ ${formatDuration(info.minutes)} con paradas`)}
            </Text>
            <Text style={styles.cardSub}>
              {tx(
                `${formatDuration(info.moving)} moving · you can change your pace below`,
                `${formatDuration(info.moving)} en movimiento · puedes cambiar tu ritmo abajo`,
              )}
            </Text>
          </View>
        </View>

        {info.kind === "point_to_point" && (
          <View style={styles.list}>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowLabel}>
                  {tx("Out and back the same way", "Ida y vuelta por el mismo camino")}
                </Text>
                <Text style={styles.hint}>
                  {tx(
                    "This route is one way. When you reach the end, the return starts by itself.",
                    "Esta ruta es lineal. Al llegar al final, la vuelta empieza sola.",
                  )}
                </Text>
              </View>
              <Switch
                value={roundTrip}
                onValueChange={setRoundTrip}
                trackColor={{ true: "#bf4e2a", false: "#d9cfc2" }} thumbColor="#ffffff"
                accessibilityLabel={tx("Come back the same way", "Volver por el mismo camino")}
              />
            </View>
          </View>
        )}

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
                {rain
                  ? " · " +
                    (rain.maxProb >= 30
                      ? tx(
                          `Rain chance up to ${rain.maxProb}% around ${rain.atIso.slice(11, 16)}`,
                          `Lluvia: hasta un ${rain.maxProb} % hacia las ${rain.atIso.slice(11, 16)}`,
                        )
                      : tx(`No rain expected (≤${rain.maxProb}%)`, `Sin lluvia prevista (≤${rain.maxProb} %)`))
                  : ""}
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
              onPress={() => {
                dirTouched.current = true;
                setDir(d);
              }}
              style={[styles.segItem, dir === d && styles.segOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: dir === d }}
            >
              <Text style={[styles.segText, dir === d && styles.segTextOn]}>
                {d === "fwd" ? dirLabels.fwd : dirLabels.rev}
              </Text>
              {rec?.dir === d && (
                <Text style={[styles.recBadge, dir === d && styles.segTextOn]}>
                  ★ {tx("Recommended", "Recomendado")}
                </Text>
              )}
            </Pressable>
          ))}
        </View>
        {rec && (
          <Text style={styles.recText}>
            {rec.reason === "climb_first"
              ? tx(
                  `Start${lowName ? ` at ${lowName}` : " at the low end"}: you climb about ${rec.upFwd > rec.upRev ? rec.upFwd : rec.upRev} m on the way out, fresh, and come back downhill.`,
                  `Empieza${lowName ? ` en ${lowName}` : " por el extremo bajo"}: subes unos ${rec.upFwd > rec.upRev ? rec.upFwd : rec.upRev} m a la ida, con las piernas frescas, y vuelves cuesta abajo.`,
                )
              : tx(
                  `${recName ? `From ${recName}` : "This way"} you climb ${Math.min(rec.upFwd, rec.upRev)} m instead of ${Math.max(rec.upFwd, rec.upRev)} m — easier if a car waits at the other end.`,
                  `${recName ? `Desde ${recName}` : "En este sentido"} subes ${Math.min(rec.upFwd, rec.upRev)} m en vez de ${Math.max(rec.upFwd, rec.upRev)} m: más cómodo si tienes un coche esperando en el otro extremo.`,
                )}
          </Text>
        )}
        <Text style={styles.hint}>{t("prep.dir.hint")}</Text>

        <Text style={styles.section}>{tx("Your pace", "Tu ritmo")}</Text>
        <View style={styles.seg}>
          {(
            [
              ["relaxed", tx("Relaxed", "Tranquilo")],
              ["normal", tx("Normal", "Normal")],
              ["fast", tx("Fast", "Rápido")],
            ] as const
          ).map(([p, label]) => (
            <Pressable
              key={p}
              onPress={() => setPace(p)}
              style={[styles.segItem, pace === p && styles.segOn]}
              accessibilityRole="button"
              accessibilityState={{ selected: pace === p }}
            >
              <Text style={[styles.segText, pace === p && styles.segTextOn]}>{label}</Text>
            </Pressable>
          ))}
        </View>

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
            <Switch value={record} onValueChange={setRecord} trackColor={{ true: "#bf4e2a", false: "#d9cfc2" }} thumbColor="#ffffff" accessibilityLabel={t("set.recordFollow")} />
          </View>
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { flex: 1 }]}>{t("set.voice")}</Text>
            <Switch value={voice} onValueChange={setVoice} trackColor={{ true: "#bf4e2a", false: "#d9cfc2" }} thumbColor="#ffffff" accessibilityLabel={t("set.voice")} />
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
  segItem: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  segOn: { backgroundColor: colors.primary },
  segText: { fontWeight: "700", color: colors.text, textAlign: "center" },
  recBadge: { fontSize: 11, fontWeight: "800", color: colors.primary, marginTop: 2 },
  recText: { fontSize: 13, color: colors.text, fontWeight: "600" },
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
