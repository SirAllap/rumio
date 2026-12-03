import { Ionicons } from "@expo/vector-icons";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { localMinutes, minutesToClock, type Suggestion } from "@/lib/afterRoute";
import { tx } from "@/lib/i18n";
import { colors, radius, spacing } from "@/lib/theme";

/** One place to go after the walk: rating, open when you arrive, how to get there, call. */
function openText(s: Suggestion): { text: string; color: string } {
  const o = s.open;
  const arr = minutesToClock(localMinutes(s.arrival, s.place.utcOffset));
  if (o.kind === "open") {
    if (o.closesAt == null) return { text: tx("Open 24 h", "Abierto 24 h"), color: colors.primary };
    const close = minutesToClock(o.closesAt);
    return s.closingSoon
      ? { text: tx(`Closes at ${close} — you arrive ${arr}`, `Cierra a las ${close}; llegas a las ${arr}`), color: "#b45309" }
      : { text: tx(`Open until ${close}`, `Abierto hasta las ${close}`), color: colors.primary };
  }
  if (o.kind === "opensLater") return { text: tx(`Opens at ${minutesToClock(o.opensAt)}`, `Abre a las ${minutesToClock(o.opensAt)}`), color: "#b45309" };
  return { text: tx("Hours unknown: call first", "Horario no disponible: llama antes"), color: colors.textFaint };
}

export function PlaceCard({ s, hideDogs }: { s: Suggestion; hideDogs?: boolean }) {
  const p = s.place;
  const open = openText(s);
  const travel = s.walk
    ? tx(`🚶 ${s.travelMin} min walk`, `🚶 ${s.travelMin} min andando`)
    : tx(`🚗 ${s.travelMin} min · ${(s.distanceM / 1000).toFixed(1)} km`, `🚗 ${s.travelMin} min · ${(s.distanceM / 1000).toFixed(1).replace(".", ",")} km`);
  const dogs = hideDogs
    ? null
    : p.dogs ? tx("🐕 Dogs welcome", "🐕 Admite perros") : p.terrace ? tx("☀️ Terrace", "☀️ Terraza") : s.dogFriendly === null ? tx("Terrace: no data", "Terraza: sin datos") : null;
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&destination_place_id=${p.id}`;
  return (
    <View style={styles.place}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{p.name}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[p.typeLabel, p.address].filter(Boolean).join(" · ")}
          </Text>
        </View>
        {p.rating != null && (
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.rating}>★ {p.rating.toFixed(1).replace(".", ",")}</Text>
            <Text style={styles.meta}>
              {tx(`${p.ratings ?? 0} reviews`, `${p.ratings ?? 0} reseñas`)}
              {p.price ? ` · ${"€".repeat(p.price)}` : ""}
            </Text>
          </View>
        )}
      </View>
      <Text style={[styles.open, { color: open.color }]}>{open.text}</Text>
      {s.callFirst && (
        <Text style={styles.callFirst}>
          {tx("Late for lunch: call to check they're still serving.", "Vas justo para comer: llama para confirmar que aún dan de comer.")}
        </Text>
      )}
      <Text style={styles.meta}>
        {travel}
        {dogs ? `   ${dogs}` : ""}
      </Text>
      <View style={styles.actions}>
        {p.phone ? (
          <Action icon="call-outline" label={tx("Call", "Llamar")} onPress={() => Linking.openURL(`tel:${p.phone!.replace(/\s/g, "")}`)} />
        ) : null}
        <Action icon="navigate-outline" label={tx("Directions", "Cómo llegar")} onPress={() => Linking.openURL(directions)} />
        {p.mapsUri ? <Action icon="map-outline" label={tx("See in Maps", "Ver en Maps")} onPress={() => Linking.openURL(p.mapsUri!)} /> : null}
      </View>
    </View>
  );
}

function Action({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.action} onPress={() => void Promise.resolve(onPress()).catch(() => undefined)} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={16} color={colors.primary} />
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  place: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border, gap: 4 },
  name: { fontSize: 16, fontWeight: "700", color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted },
  rating: { fontSize: 16, fontWeight: "800", color: "#b45309" },
  open: { fontSize: 13, fontWeight: "700", marginTop: 2 },
  callFirst: { fontSize: 12, color: "#b45309" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md, marginTop: spacing.md },
  action: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primaryBorder },
  actionText: { color: colors.primary, fontWeight: "700", fontSize: 13 },
});
