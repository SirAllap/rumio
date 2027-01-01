import { Linking, StyleSheet, Text, View } from "react-native";

import { DriveNow } from "@/components/DriveNow";
import { InfoRow } from "@/components/InfoRow";
import { openDirections } from "@/lib/directions";
import { tx } from "@/lib/i18n";
import { parkingFacts, parkingOf, searchParkingUrl } from "@/lib/parking";
import { hasGuide } from "@/lib/routeGuide";
import { colors, spacing } from "@/lib/theme";
import type { RouteDetail } from "@/lib/types";

type Pt = { lat: number; lng: number };

/**
 * Getting there, in one place: how long by car (on the
 * route's page that is at the top), where to leave it, and the way
 * to the start. Same block on the route's page and on the outing's.
 */
export function GetThere({ route, start, driveNow }: { route: RouteDetail | null; start: Pt; driveNow?: boolean }) {
  const p = parkingOf(route);
  const g = route && hasGuide(route.guide) ? route.guide.start : undefined;
  const at = g?.lat != null && g?.lng != null ? { lat: g.lat, lng: g.lng } : start;
  return (
    <View>
      <Text style={styles.h2}>{tx("Getting there", "Cómo llegar")}</Text>
      {driveNow ? <DriveNow to={at} /> : null}
      {g?.text ? <Text style={styles.text}>{g.text}</Text> : null}
      {p ? (
        <InfoRow
          icon="car-outline"
          title={p.name ? tx(`Park at ${p.name}`, `Aparcar en ${p.name}`) : tx("Drive to the closest car park", "Ir al aparcamiento más cercano")}
          sub={parkingFacts(p)}
          go="navigate-outline"
          onPress={() => void openDirections(p.lat, p.lng)}
        />
      ) : null}
      <InfoRow
        icon="location-outline"
        title={tx("Go to the start of the route", "Ir al inicio de la ruta")}
        go="navigate-outline"
        onPress={() => void openDirections(at.lat, at.lng)}
      />
      {p ? null : (
        <InfoRow
          icon="car-outline"
          title={g?.parking ?? tx("Find parking near the start", "Buscar dónde aparcar cerca")}
          sub={tx("See car parks on Google Maps", "Ver aparcamientos en Google Maps")}
          go="open-outline"
          onPress={() => void Linking.openURL(searchParkingUrl(at.lat, at.lng)).catch(() => undefined)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  h2: { fontSize: 20, fontWeight: "800", color: colors.text, marginBottom: 4 },
  text: { fontSize: 15, lineHeight: 22, color: colors.text, marginBottom: spacing.sm },
});
