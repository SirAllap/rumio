import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import * as Location from "expo-location";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { useOffline } from "@/lib/connectivity";
import { clock } from "@/lib/dayPlan";
import { formatDistance, formatDuration } from "@/lib/format";
import { tx } from "@/lib/i18n";
import { cachedDriveTime, driveTime, PLACES_ENABLED } from "@/lib/places";
import { colors, getBrandText, radius, spacing } from "@/lib/theme";
import { currentPos, roughDriveMin } from "@/lib/useDriveTimes";

type Pt = { lat: number; lng: number };
type Shown = { min: number; km?: number; kind: "live" | "saved" | "rough"; at: number };

/**
 * How long by car from where you are right now, with the traffic of this
 * moment. Always there on a route: it says what's missing (permission, signal)
 * instead of disappearing. Worked out again each time you come back.
 */
export function DriveNow({ to }: { to: Pt }) {
  const offline = useOffline();
  const [res, setRes] = useState<Shown | null>(null);
  const [busy, setBusy] = useState(true);
  const [denied, setDenied] = useState(false);
  const turn = useRef(0);
  const { lat, lng } = to;

  const compute = useCallback(
    async (ask = false) => {
      const mine = ++turn.current;
      const show = (r: Shown) => mine === turn.current && setRes(r);
      setBusy(true);
      try {
        let perm = await Location.getForegroundPermissionsAsync();
        if (perm.status !== "granted" && ask) {
          if (perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
          else void Linking.openSettings();
        }
        if (mine !== turn.current) return;
        setDenied(perm.status !== "granted");
        if (perm.status !== "granted") return;
        const pos = await currentPos();
        if (!pos || mine !== turn.current) return;
        const from = { lat: pos.latitude, lng: pos.longitude };
        const dest = { lat, lng };
        const rough = (): Shown => ({ min: roughDriveMin(pos, lat, lng), kind: "rough", at: Date.now() });
        const saved = cachedDriveTime(from, dest);
        if (saved) show({ ...saved, kind: "saved" });
        if (!PLACES_ENABLED) return show(rough());
        try {
          show({ ...(await driveTime(from, dest)), kind: "live", at: Date.now() });
        } catch {
          if (!saved) show(rough());
        }
      } catch {
        // No position: the row offers to try again.
      } finally {
        if (mine === turn.current) setBusy(false);
      }
    },
    [lat, lng],
  );

  useFocusEffect(
    useCallback(() => {
      void compute();
      return () => {
        turn.current++;
      };
      // Signal back: ask again.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [compute, offline]),
  );

  const title = denied
    ? tx("How long by car from here?", "¿Cuánto tardas en coche desde aquí?")
    : res
      ? tx(`${res.kind === "rough" ? "About " : ""}${formatDuration(res.min)} by car`, `${res.kind === "rough" ? "Unos " : ""}${formatDuration(res.min)} en coche`)
      : busy
        ? tx("Working out the drive…", "Calculando el coche…")
        : tx("Couldn't work out the drive", "No se pudo calcular el coche");
  const sub = denied
    ? tx("Tap to allow your location", "Toca para permitir tu ubicación")
    : !res
      ? busy
        ? tx("From where you are now", "Desde donde estás ahora")
        : tx("Tap to try again", "Toca para reintentar")
      : res.kind === "live"
        ? tx(`Leaving now you'd arrive at ${clock(new Date(res.at + res.min * 60_000))}`, `Si sales ahora llegas a las ${clock(new Date(res.at + res.min * 60_000))}`)
        : res.kind === "saved"
          ? busy
            ? tx("Updating with the traffic right now…", "Actualizando con el tráfico de ahora…")
            : tx(`No live traffic: worked out at ${clock(new Date(res.at))}`, `Sin tráfico en directo: calculado a las ${clock(new Date(res.at))}`)
          : tx("Estimate without traffic. Tap to try again", "Estimación sin tráfico. Toca para reintentar");

  return (
    <Pressable
      style={({ pressed }) => [styles.box, pressed && { opacity: 0.7 }]}
      onPress={() => void compute(true)}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      accessibilityHint={tx("Works it out again from where you are", "Lo vuelve a calcular desde donde estás")}
    >
      <Ionicons name="car" size={26} color={getBrandText()} />
      <View style={{ flex: 1 }}>
        <Text style={styles.main}>
          {title}
          {res?.km != null && !denied ? <Text style={styles.km}>{` · ${formatDistance(res.km)}`}</Text> : null}
        </Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      {busy ? <ActivityIndicator size="small" color={getBrandText()} /> : <Ionicons name={denied ? "chevron-forward" : "refresh"} size={20} color={colors.textMuted} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    padding: spacing.lg,
    marginTop: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  main: { fontSize: 18, fontWeight: "800", color: colors.text },
  km: { fontSize: 15, fontWeight: "600", color: colors.textMuted },
  sub: { fontSize: 14, color: colors.textMuted, marginTop: 2 },
});
