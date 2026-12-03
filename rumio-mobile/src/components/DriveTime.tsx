import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { useOffline } from "@/lib/connectivity";
import { formatDuration } from "@/lib/format";
import { tx } from "@/lib/i18n";
import { cachedDriveTime, driveTime, PLACES_ENABLED, type DriveTime as DT } from "@/lib/places";
import { colors, radius, spacing } from "@/lib/theme";

type Pt = { lat: number; lng: number };

/**
 * "🚗 1 h 12 min en coche desde donde estás": driving time with today's traffic
 * from your current position to the trailhead, so you don't have to open Maps.
 * Follows you: a different town another day gives a different answer.
 */
export function DriveTime({ to }: { to: Pt }) {
  const offline = useOffline();
  const [perm, setPerm] = useState<"unknown" | "granted" | "denied">("unknown");
  const [res, setRes] = useState<DT | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const { lat: toLat, lng: toLng } = to;
  const compute = useCallback(async () => {
    const dest = { lat: toLat, lng: toLng };
    setBusy(true);
    setFailed(false);
    try {
      // Last known position answers at once; a fresh fix only if there's none.
      const pos =
        (await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 }).catch(() => null)) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const from = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      const saved = cachedDriveTime(from, dest);
      if (saved) setRes(saved);
      setRes(await driveTime(from, dest));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }, [toLat, toLng]);

  useEffect(() => {
    if (!PLACES_ENABLED) return;
    void Location.getForegroundPermissionsAsync()
      .then((p) => {
        const g = p.status === "granted";
        setPerm(g ? "granted" : "denied");
        if (g) void compute();
      })
      .catch(() => setPerm("denied"));
  }, [compute, offline]);

  if (!PLACES_ENABLED) return null;

  if (perm === "denied") {
    return (
      <Pressable
        style={styles.box}
        accessibilityRole="button"
        onPress={async () => {
          const r = await Location.requestForegroundPermissionsAsync().catch(() => null);
          if (r?.status === "granted") {
            setPerm("granted");
            void compute();
          }
        }}
      >
        <Ionicons name="car-outline" size={20} color={colors.primary} />
        <Text style={styles.link}>{tx("How long by car from here?", "¿Cuánto tardo en coche desde aquí?")}</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.box} accessibilityLiveRegion="polite">
      <Ionicons name="car-outline" size={20} color={colors.primary} />
      <View style={{ flex: 1 }}>
        {res ? (
          <>
            <Text style={styles.main}>
              {tx(`${formatDuration(res.min)} by car`, `${formatDuration(res.min)} en coche`)}
              <Text style={styles.km}>{`  ·  ${String(res.km).replace(".", ",")} km`}</Text>
            </Text>
            <Text style={styles.sub}>
              {offline || failed
                ? tx("From where you were, last time it was checked", "Desde donde estabas la última vez que se calculó")
                : tx("From where you are, with today's traffic", "Desde donde estás, con el tráfico de ahora")}
            </Text>
          </>
        ) : busy ? (
          <Text style={styles.sub}>{tx("Working out the drive…", "Calculando el trayecto en coche…")}</Text>
        ) : (
          <Pressable onPress={() => void compute()} accessibilityRole="button">
            <Text style={styles.link}>
              {offline
                ? tx("No signal: can't work out the drive", "Sin cobertura: no se puede calcular el coche")
                : tx("Couldn't work out the drive. Retry", "No se pudo calcular el coche. Reintentar")}
            </Text>
          </Pressable>
        )}
      </View>
      {busy && res ? <ActivityIndicator size="small" color={colors.primary} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    padding: spacing.lg,
    marginTop: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySurfaceFaint,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  main: { fontSize: 16, fontWeight: "800", color: colors.text },
  km: { fontSize: 14, fontWeight: "600", color: colors.textMuted },
  sub: { fontSize: 12, color: colors.textMuted },
  link: { fontSize: 14, fontWeight: "700", color: colors.primary },
});
