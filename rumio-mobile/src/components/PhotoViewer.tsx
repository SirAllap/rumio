import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useState } from "react";
import { FlatList, Linking, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { tx } from "@/lib/i18n";

export interface ViewerPhoto {
  key: string;
  uri: string;
  author?: string;
  date?: string;
  lat?: number;
  lng?: number;
  caption?: string;
  /** Credit line shown instead of "de @author" (free licences, Google). */
  credit?: string;
  /** Tapping the credit opens this (licence/contributor page). */
  creditUrl?: string;
}

/** Full-screen photo viewer: swipe between photos, see who/when/where. */
export function PhotoViewer({
  photos,
  index,
  onClose,
}: {
  photos: ViewerPhoto[];
  index: number | null;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(index ?? 0);
  if (index == null) return null;
  const p = photos[current] ?? photos[0];

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.back}>
        <FlatList
          data={photos}
          horizontal
          pagingEnabled
          initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(it) => it.key}
          onMomentumScrollEnd={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <View style={{ width, height, justifyContent: "center" }}>
              <Image source={{ uri: item.uri }} style={{ width, height: height * 0.75 }} contentFit="contain" />
            </View>
          )}
        />
        <View style={[styles.top, { top: insets.top + 8 }]}>
          <Text style={styles.counter}>
            {current + 1} / {photos.length}
          </Text>
          <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel={tx("Close", "Cerrar")}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
        </View>
        {p && (
          <View style={[styles.bottom, { paddingBottom: insets.bottom + 16 }]}>
            {p.caption ? <Text style={styles.caption}>{p.caption}</Text> : null}
            {p.credit ? (
              <Text
                style={[styles.meta, p.creditUrl ? styles.metaLink : null]}
                onPress={p.creditUrl ? () => void Linking.openURL(p.creditUrl as string) : undefined}
                accessibilityRole={p.creditUrl ? "link" : undefined}
              >
                {p.credit}
              </Text>
            ) : (
              <Text style={styles.meta}>
                {[p.author ? tx(`by @${p.author}`, `de @${p.author}`) : "", p.date ?? ""].filter(Boolean).join(" · ")}
              </Text>
            )}
            {p.lat != null && p.lng != null && (
              <Pressable
                onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`)}
                style={styles.where}
                accessibilityRole="link"
              >
                <Ionicons name="location" size={16} color="#fff" />
                <Text style={styles.whereText}>{tx("See where it was taken", "Ver dónde se hizo")}</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  back: { flex: 1, backgroundColor: "#000" },
  top: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  counter: { color: "#fff", fontWeight: "700" },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, gap: 8, backgroundColor: "rgba(0,0,0,0.55)" },
  caption: { color: "#fff", fontSize: 15, fontWeight: "700" },
  meta: { color: "rgba(255,255,255,0.85)", fontSize: 13 },
  metaLink: { textDecorationLine: "underline" },
  where: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)" },
  whereText: { color: "#fff", fontWeight: "700" },
});
