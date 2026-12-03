import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { minutesToClock } from "@/lib/afterRoute";
import { useOffline } from "@/lib/connectivity";
import { tx } from "@/lib/i18n";
import { cachedVets, PLACES_ENABLED, rankVets, vetsNear, type VetOption, type VetSearch } from "@/lib/places";
import { colors, radius, spacing } from "@/lib/theme";

function openText(o: VetOption): { text: string; color: string } {
  const s = o.open;
  if (s.kind === "open")
    return s.closesAt == null
      ? { text: tx("Open 24 h", "Abierto 24 h"), color: colors.primary }
      : { text: tx(`Open until ${minutesToClock(s.closesAt)}`, `Abierto hasta las ${minutesToClock(s.closesAt)}`), color: colors.primary };
  if (s.kind === "opensLater") return { text: tx(`Opens at ${minutesToClock(s.opensAt)}`, `Abre a las ${minutesToClock(s.opensAt)}`), color: "#b45309" };
  if (s.kind === "closed") return { text: tx("Closed now", "Cerrado ahora"), color: colors.textFaint };
  return { text: tx("Hours unknown: call", "Horario sin datos: llama"), color: colors.textFaint };
}

/**
 * The nearest vets to a point, open ones first, with phone and directions.
 * Searched once and kept on the phone, so they show with no signal.
 * `auto` searches by itself (route page with dogs); otherwise on tap.
 */
export function VetNearby({ lat, lng, auto = true, compact }: { lat: number; lng: number; auto?: boolean; compact?: boolean }) {
  const offline = useOffline();
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const [res, setRes] = useState<{ key: string; data: VetSearch | null } | null>(null);
  const [asked, setAsked] = useState(auto);
  const [at] = useState(() => new Date());
  const cached = useMemo(() => cachedVets(lat, lng), [lat, lng]);
  const data = res?.key === key ? res.data : cached;
  const want = asked && PLACES_ENABLED && !offline;

  useEffect(() => {
    if (!want) return;
    let alive = true;
    vetsNear(lat, lng)
      .then((d) => alive && setRes({ key, data: d }))
      .catch(() => alive && setRes({ key, data: null }));
    return () => {
      alive = false;
    };
  }, [want, lat, lng, key]);

  if (!PLACES_ENABLED) return null;
  const loading = want && res?.key !== key && !cached;
  const list = data ? rankVets(data, { lat, lng }, at, compact ? 2 : 4) : [];

  return (
    <View style={styles.box}>
      <Text style={styles.title}>🏥 {tx("Nearest vets", "Veterinarios cerca")}</Text>
      {!asked && !data ? (
        <Pressable style={styles.btn} onPress={() => setAsked(true)} accessibilityRole="button">
          <Text style={styles.btnText}>{tx("Find vets near here", "Buscar veterinarios cerca")}</Text>
        </Pressable>
      ) : loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : !list.length ? (
        <Text style={styles.muted}>
          {offline
            ? tx("No connection and nothing saved for this area.", "Sin conexión y nada guardado para esta zona.")
            : res?.data === null
            ? tx("Couldn't search now.", "No se pudo buscar ahora.")
            : tx("No vets found within 40 km.", "No hay veterinarios a menos de 40 km.")}
        </Text>
      ) : (
        list.map((o) => {
          const open = openText(o);
          const p = o.place;
          const directions = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&destination_place_id=${p.id}`;
          return (
            <View key={p.id} style={styles.vet}>
              <Text style={styles.name}>
                {p.name}
                {o.urgent ? tx("  · emergencies", "  · urgencias") : ""}
              </Text>
              <Text style={[styles.meta, { color: open.color }]}>
                {open.text} · 🚗 {o.estimated ? "~" : ""}
                {o.min} min
              </Text>
              <View style={styles.actions}>
                {p.phone ? (
                  <Pressable style={styles.action} onPress={() => Linking.openURL(`tel:${p.phone!.replace(/\s/g, "")}`).catch(() => undefined)} accessibilityRole="button">
                    <Ionicons name="call-outline" size={15} color={colors.primary} />
                    <Text style={styles.actionText}>{p.phone}</Text>
                  </Pressable>
                ) : null}
                <Pressable style={styles.action} onPress={() => Linking.openURL(directions).catch(() => undefined)} accessibilityRole="button">
                  <Ionicons name="navigate-outline" size={15} color={colors.primary} />
                  <Text style={styles.actionText}>{tx("Directions", "Cómo llegar")}</Text>
                </Pressable>
              </View>
            </View>
          );
        })
      )}
      {list.length ? (
        <Text style={styles.source}>
          {tx("Google Maps; saved on your phone for when there's no signal. Call before going.", "Google Maps; guardado en el móvil para cuando no haya cobertura. Llama antes de ir.")}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm, marginTop: spacing.sm },
  title: { fontSize: 14, fontWeight: "800", color: colors.text },
  vet: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: spacing.sm, gap: 2 },
  name: { fontSize: 14, fontWeight: "700", color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginTop: 4 },
  action: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4 },
  actionText: { fontSize: 13, color: colors.primary, fontWeight: "700" },
  muted: { fontSize: 13, color: colors.textMuted },
  btn: { alignSelf: "flex-start", borderWidth: 1, borderColor: colors.primary, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  btnText: { color: colors.primary, fontWeight: "700", fontSize: 13 },
  source: { fontSize: 11, color: colors.textFaint },
});
