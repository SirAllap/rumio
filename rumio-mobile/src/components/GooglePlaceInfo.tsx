import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import type { ViewerPhoto } from "@/components/PhotoViewer";
import { PoiPhotoStrip, toViewer, useGooglePlace } from "@/components/PoiPhotos";
import { tx } from "@/lib/i18n";

/**
 * The map card's body for one of Google Maps' own places (a waterfall, a
 * viewpoint, a bar…): what it is, its rating, Google's short description and
 * photos, and a link to open it in Google Maps.
 */
export function GooglePlaceInfo({
  placeId,
  name,
  onOpen,
}: {
  placeId: string;
  name: string;
  onOpen: (photos: ViewerPhoto[], index: number) => void;
}) {
  const place = useGooglePlace(placeId, name);
  if (!place) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="small" color="#bf4e2a" />
        <Text style={styles.muted}>{tx("Asking Google Maps…", "Consultando Google Maps…")}</Text>
      </View>
    );
  }
  const meta = [
    place.kind,
    place.rating != null ? `★ ${place.rating.toFixed(1).replace(".", ",")}${place.ratings ? ` (${place.ratings})` : ""}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <View style={{ gap: 8 }}>
      {meta ? <Text style={styles.meta}>{meta}</Text> : null}
      <PoiPhotoStrip photos={place.photos} onOpen={(i) => onOpen(toViewer(place.name, place.photos), i)} />
      {place.summary || place.address ? (
        <ScrollView style={{ maxHeight: 90 }}>
          {place.summary ? <Text style={styles.body}>{place.summary}</Text> : null}
          {place.address ? <Text style={styles.muted}>{place.address}</Text> : null}
        </ScrollView>
      ) : null}
      <Pressable
        onPress={() => void Linking.openURL(place.mapsUrl)}
        style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}
        accessibilityRole="link"
      >
        <Ionicons name="open-outline" size={15} color="#8e3a1f" />
        <Text style={styles.linkText}>{tx("Open in Google Maps", "Abrir en Google Maps")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  meta: { fontSize: 13, fontWeight: "700", color: "#746a5e" },
  body: { fontSize: 14, lineHeight: 20, color: "#22201d" },
  muted: { fontSize: 13, color: "#746a5e" },
  link: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: "#f6e4dc",
  },
  linkText: { color: "#8e3a1f", fontWeight: "800", fontSize: 13 },
});
