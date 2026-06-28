import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { getUserCollections } from "@/lib/api";
import type { Collection } from "@/lib/types";

export function CollectionsRow({ username }: { username: string }) {
  const router = useRouter();
  const [collections, setCollections] = useState<Collection[]>([]);

  useEffect(() => {
    let active = true;
    getUserCollections(username)
      .then((d) => active && setCollections(d.results))
      .catch(() => active && setCollections([]));
    return () => {
      active = false;
    };
  }, [username]);

  if (collections.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Lists</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {collections.map((c) => (
          <Pressable
            key={c.id}
            style={styles.card}
            onPress={() => router.push(`/collection/${c.id}`)}
          >
            <View style={styles.cover}>
              {c.cover ? (
                <Image source={{ uri: c.cover }} style={styles.coverImg} />
              ) : (
                <Ionicons name="layers-outline" size={24} color="#9ca3af" />
              )}
            </View>
            <Text style={styles.name} numberOfLines={1}>
              {c.name}
            </Text>
            <Text style={styles.count}>
              {c.route_count} {c.route_count === 1 ? "route" : "routes"}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch", marginTop: 16 },
  title: { fontSize: 16, fontWeight: "700", color: "#111827", marginBottom: 8 },
  card: { width: 140, marginRight: 12 },
  cover: {
    height: 84,
    borderRadius: 10,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  coverImg: { width: "100%", height: "100%" },
  name: { marginTop: 6, fontWeight: "600", color: "#111827" },
  count: { fontSize: 12, color: "#6b7280" },
});
