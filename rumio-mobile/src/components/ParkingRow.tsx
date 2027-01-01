import { Ionicons } from "@expo/vector-icons";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";

import { openDirections } from "@/lib/directions";
import { tx } from "@/lib/i18n";
import { parkingFacts, parkingOf, searchParkingUrl } from "@/lib/parking";
import { colors, getBrandText, spacing } from "@/lib/theme";
import type { RouteDetail } from "@/lib/types";

/** Where to leave the car: directions to the car park we know, or a search around the start. */
export function ParkingRow({ route, start }: { route: RouteDetail | null; start: { lat: number; lng: number } }) {
  const p = parkingOf(route);
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
      onPress={() => (p ? void openDirections(p.lat, p.lng) : void Linking.openURL(searchParkingUrl(start.lat, start.lng)).catch(() => undefined))}
      accessibilityRole="button"
    >
      <Ionicons name="car-outline" size={22} color={getBrandText()} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{p ? (p.name ? tx(`Park at ${p.name}`, `Aparcar en ${p.name}`) : tx("Closest car park", "Aparcamiento más cercano")) : tx("Find parking near the start", "Buscar dónde aparcar cerca")}</Text>
        <Text style={styles.sub}>{p ? parkingFacts(p) : tx("None on record for this route. Opens Google Maps.", "No tenemos ninguno apuntado. Abre Google Maps.")}</Text>
      </View>
      <Ionicons name={p ? "navigate-outline" : "open-outline"} size={19} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.lg, minHeight: 56, paddingVertical: 8 },
  title: { fontSize: 16, fontWeight: "600", color: colors.text },
  sub: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: 1 },
});
