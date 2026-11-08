import { Ionicons } from "@expo/vector-icons";
import { useKeepAwake } from "expo-keep-awake";
import * as Location from "expo-location";
import { Redirect, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import MapView, { Marker, Polyline, type Region } from "react-native-maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, LoadingState } from "@/components/ui";
import { mapThemeProps } from "@/lib/mapStyle";
import { getRoute, getWaypoints } from "@/lib/api";
import { getOfflineRoute } from "@/lib/offline";
import { formatDistance } from "@/lib/format";
import {
  cumulativeDistances,
  distanceAlong,
  distanceRemaining,
  type LatLng,
  nearestOnPath,
  nextAhead,
} from "@/lib/gpx";
import { notifySuccess, tapLight, warn } from "@/lib/haptics";
import { MAPS_ENABLED } from "@/lib/maps";
import { usePremium } from "@/lib/premium";
import { bearingToTarget, crossedRemainingKm, guidanceTarget, hintFor, relativeBearing } from "@/lib/guidance";
import { t, useLang } from "@/lib/i18n";
import { getPrefs } from "@/lib/prefs";
import { speak, stopSpeaking } from "@/lib/voice";
import { colors, radius, shadows, spacing } from "@/lib/theme";
import { MapUnavailable } from "@/components/MapUnavailable";

// GPS fixes worse than this accuracy (m) are ignored, as in the recorder.
const GPS_ACCURACY_LIMIT_M = 50;
// How far off the polyline (m) counts as "off route".
const OFF_ROUTE_THRESHOLD_M = 40;
// Distance to the end (m) that counts as "arrived".
const ARRIVAL_M = 25;

type WaypointAlong = { name: string; alongM: number };

export default function NavigateScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  // Keep the screen on while following a trail; the foreground location watcher
  // (and HUD) stop updating once the device locks. Auto-deactivates on unmount.
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const premium = usePremium();

  const [coords, setCoords] = useState<LatLng[]>([]);
  const [waypointPins, setWaypointPins] = useState<
    { name: string; latitude: number; longitude: number }[]
  >([]);
  const [waypointsAlong, setWaypointsAlong] = useState<WaypointAlong[]>([]);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);

  const [offRouteM, setOffRouteM] = useState<number | null>(null);
  const [remainingM, setRemainingM] = useState<number | null>(null);
  const [nextWp, setNextWp] = useState<WaypointAlong | null>(null);
  const [arrived, setArrived] = useState(false);
  useLang();
  // Spoken alerts are opt-in (off by default; vibration is always on).
  const [voice, setVoice] = useState(() => getPrefs().voice);
  const voiceRef = useRef(getPrefs().voice);
  voiceRef.current = voice;
  // Where to head next: degrees clockwise from the way the phone is facing.
  const [relBearing, setRelBearing] = useState<number | null>(null);
  const prevRemaining = useRef<number | null>(null);

  const sub = useRef<Location.LocationSubscription | null>(null);
  const wasOffRoute = useRef(false);
  const hasArrived = useRef(false);
  // Recomputed when coords change; read inside the location callback.
  const pathRef = useRef<LatLng[]>([]);
  const cumRef = useRef<number[]>([]);
  const wpRef = useRef<WaypointAlong[]>([]);

  // Load the route geometry + waypoints, then start watching location.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // Try the network, then fall back to the offline download so a
        // premium user can actually FOLLOW a downloaded route with no signal —
        // the whole point of offline maps.
        let route;
        let wps;
        try {
          route = await getRoute(id);
          wps = await getWaypoints(id).catch(() => []);
        } catch {
          const cached = await getOfflineRoute(id);
          if (!cached) {
            if (active) setCoords([]);
            return;
          }
          route = cached.route;
          wps = cached.waypoints;
        }
        if (!active) return;
        const path: LatLng[] = route.path.coordinates.map(([lng, lat]) => ({
          latitude: lat,
          longitude: lng,
        }));
        const cum = cumulativeDistances(path);
        pathRef.current = path;
        cumRef.current = cum;
        setCoords(path);

        if (!active) return;
        const pins = wps
          .filter((w) => w.point?.coordinates?.length === 2)
          .map((w) => ({
            name: w.name,
            latitude: w.point.coordinates[1],
            longitude: w.point.coordinates[0],
          }));
        const along: WaypointAlong[] = pins
          .map((p) => ({
            name: p.name,
            alongM: distanceAlong(
              path,
              nearestOnPath({ latitude: p.latitude, longitude: p.longitude }, path),
              cum,
            ),
          }))
          .sort((a, b) => a.alongM - b.alongM);
        wpRef.current = along;
        setWaypointPins(pins);
        setWaypointsAlong(along);
      } catch {
        if (active) setCoords([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  // Start the GPS subscription once the path is known.
  useEffect(() => {
    if (coords.length === 0) return;
    let cancelled = false;
    (async () => {
      const { status, canAskAgain } =
        await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        if (!canAskAgain) {
          Alert.alert(
            "Location is off",
            "Enable location access for Rumio in Settings to follow a trail.",
            [
              { text: "Not now", style: "cancel" },
              { text: "Open settings", onPress: () => Linking.openSettings() },
            ],
          );
        }
        if (!cancelled) setDenied(true);
        return;
      }
      let s: Location.LocationSubscription;
      try {
        s = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          distanceInterval: 5,
          timeInterval: 2000,
        },
        (loc) => {
          if (
            loc.coords.accuracy != null &&
            loc.coords.accuracy > GPS_ACCURACY_LIMIT_M
          ) {
            return;
          }
          const here = {
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
          };
          const path = pathRef.current;
          const cum = cumRef.current;
          const nearest = nearestOnPath(here, path);
          const along = distanceAlong(path, nearest, cum);
          const remaining = distanceRemaining(path, nearest, cum);
          setOffRouteM(nearest.distanceM);
          setRemainingM(remaining);
          setNextWp(nextAhead(wpRef.current, along));

          // Edge-triggered off-route alert (fires once on departure).
          const off = nearest.distanceM > OFF_ROUTE_THRESHOLD_M;
          if (off && !wasOffRoute.current) {
            warn();
            if (voiceRef.current) speak(t("nav.say.off"));
          }
          if (!off && wasOffRoute.current) {
            notifySuccess();
            if (voiceRef.current) speak(t("nav.say.back"));
          }
          wasOffRoute.current = off;

          // Direction hint: where to go relative to where the phone is facing.
          // The compass heading is only meaningful while moving.
          const target = guidanceTarget(path, nearest, off);
          const toTarget = bearingToTarget(here, target);
          const h = loc.coords.heading;
          const moving = (loc.coords.speed ?? 0) > 0.5 && h != null && h >= 0;
          setRelBearing(relativeBearing(toTarget, moving ? (h as number) : 0));

          // "N km left" once per whole kilometre.
          const crossed = crossedRemainingKm(prevRemaining.current, remaining);
          prevRemaining.current = remaining;
          if (crossed != null && !hasArrived.current) {
            tapLight();
            if (voiceRef.current) {
              speak(crossed === 1 ? t("nav.say.km1") : t("nav.say.kmN", { km: crossed }));
            }
          }

          // Edge-triggered arrival.
          if (remaining <= ARRIVAL_M && !hasArrived.current) {
            hasArrived.current = true;
            setArrived(true);
            notifySuccess();
            if (voiceRef.current) speak(t("nav.say.arrived"));
          }
        },
        );
      } catch {
        if (!cancelled) setDenied(true);
        return;
      }
      if (cancelled) s.remove();
      else sub.current = s;
    })();
    return () => {
      cancelled = true;
      sub.current?.remove();
      sub.current = null;
    };
  }, [coords.length]);

  useEffect(() => () => stopSpeaking(), []);

  const region = useMemo<Region | undefined>(() => {
    if (coords.length === 0) return undefined;
    // Single-pass min/max — spreading a long track into Math.min/max(...arr)
    // overflows the JS argument/stack limit on long routes.
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const c of coords) {
      if (c.latitude < minLat) minLat = c.latitude;
      if (c.latitude > maxLat) maxLat = c.latitude;
      if (c.longitude < minLng) minLng = c.longitude;
      if (c.longitude > maxLng) maxLng = c.longitude;
    }
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.4, 0.01),
      longitudeDelta: Math.max((maxLng - minLng) * 1.4, 0.01),
    };
  }, [coords]);

  // Turn-by-turn navigation is a premium feature. Guard the screen itself so a
  // deep link can't bypass the gated entry button (server stays the backstop).
  if (!premium) return <Redirect href="/premium" />;
  if (loading) return <LoadingState />;
  if (coords.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>This route has no track to follow.</Text>
        <Button title="Go back" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }
  if (!MAPS_ENABLED) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: "Navigate" }} />
        <MapUnavailable message="Live trail navigation needs maps, which aren't available in this build." />
        <Button title="Go back" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  const isOff = offRouteM != null && offRouteM > OFF_ROUTE_THRESHOLD_M;
  // Distance to the next waypoint = its along-track position minus how far we've come.
  const total = cumRef.current[cumRef.current.length - 1] ?? 0;
  const currentAlong = remainingM == null ? 0 : total - remainingM;
  const distToNextKm = nextWp ? Math.max(0, nextWp.alongM - currentAlong) / 1000 : 0;

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <MapView
        {...mapThemeProps()}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        showsUserLocation
        followsUserLocation
      >
        <Polyline coordinates={coords} strokeColor={colors.mapTrack} strokeWidth={4} />
        <Marker coordinate={coords[0]} title="Start" pinColor={colors.primary} />
        <Marker coordinate={coords[coords.length - 1]} title="Finish" />
        {waypointPins.map((w, i) => (
          <Marker
            key={`${w.latitude},${w.longitude},${i}`}
            coordinate={{ latitude: w.latitude, longitude: w.longitude }}
            title={w.name}
            pinColor={colors.waypoint}
          />
        ))}
      </MapView>

      {(isOff || denied) && (
        <View
          style={[
            styles.banner,
            { top: insets.top + 8 },
            denied && styles.bannerNeutral,
          ]}
        >
          <Ionicons
            name={denied ? "location-outline" : "warning"}
            size={16}
            color={colors.white}
          />
          <Text style={styles.bannerText}>
            {denied
              ? t("nav.locationOff")
              : t("nav.offRoute", { d: formatDistance((offRouteM ?? 0) / 1000) })}
          </Text>
        </View>
      )}

      <Pressable
        style={[styles.voiceBtn, { top: insets.top + 8 }]}
        onPress={() => {
          setVoice((v) => {
            if (v) stopSpeaking();
            return !v;
          });
        }}
        accessibilityRole="button"
        accessibilityLabel={voice ? t("nav.voiceOn") : t("nav.voiceOff")}
      >
        <Ionicons name={voice ? "volume-high" : "volume-mute"} size={20} color={colors.white} />
      </Pressable>

      <View style={[styles.hud, { bottom: insets.bottom + 8 }]}>
        {arrived ? (
          <Text style={styles.arrived}>{t("nav.arrived")} 🎉</Text>
        ) : (
          <>
            {relBearing != null && (
              <View style={styles.hintRow}>
                <View style={styles.hintArrow}>
                  <Ionicons
                    name="arrow-up"
                    size={26}
                    color={colors.white}
                    style={{ transform: [{ rotate: `${relBearing}deg` }] }}
                  />
                </View>
                <Text style={styles.hintText}>
                  {isOff ? t("nav.hint.off") : t(`nav.hint.${hintFor(relBearing)}`)}
                </Text>
              </View>
            )}
            <View style={styles.metrics}>
              <Metric
                label={t("nav.remaining")}
                value={remainingM == null ? "—" : formatDistance(remainingM / 1000)}
              />
              <Metric
                label={t("nav.offTrack")}
                value={offRouteM == null ? "—" : formatDistance(offRouteM / 1000)}
              />
            </View>
          </>
        )}
        {nextWp && !arrived && (
          <Text style={styles.next}>
            <Ionicons name="flag" size={13} color={colors.waypoint} /> {t("nav.next")}:{" "}
            {nextWp.name}
            {remainingM != null ? ` · ${formatDistance(distToNextKm)}` : ""}
          </Text>
        )}
        <Button
          title={t("nav.exit")}
          variant="secondary"
          icon="close"
          onPress={() => router.back()}
        />
      </View>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  hintRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.sm },
  hintArrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  hintText: { fontSize: 18, fontWeight: "800", color: colors.text },
  voiceBtn: {
    position: "absolute",
    right: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(17,24,39,0.85)",
    alignItems: "center",
    justifyContent: "center",
  },
  container: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.xxl },
  muted: { color: colors.textMuted },
  banner: {
    position: "absolute",
    // `top` is applied at runtime from safe-area insets.
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.danger,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    ...shadows.card,
  },
  bannerNeutral: { backgroundColor: colors.textMuted },
  bannerText: { color: colors.white, fontWeight: "700", flex: 1 },
  hud: {
    position: "absolute",
    // `bottom` is applied at runtime from safe-area insets.
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.lg,
    ...shadows.card,
  },
  metrics: { flexDirection: "row", justifyContent: "space-around" },
  metric: { alignItems: "center" },
  metricLabel: { fontSize: 12, color: colors.textMuted },
  metricValue: { fontSize: 22, fontWeight: "800", color: colors.text },
  next: { color: colors.text, fontWeight: "600" },
  arrived: { fontSize: 18, fontWeight: "800", color: colors.primary, textAlign: "center" },
});
