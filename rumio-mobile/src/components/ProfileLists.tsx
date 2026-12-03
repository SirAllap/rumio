import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { getUserCollections } from "@/lib/api";
import { colors, radius, spacing } from "@/lib/theme";
import type { Collection } from "@/lib/types";
import { tx } from "@/lib/i18n";

/**
 * A user's collections rendered as a vertical list — the body of the profile
 * "Lists" tab (the web profile's Lists tab equivalent).
 */
export function ProfileLists({ username }: { username: string }) {
  const router = useRouter();
  const [collections, setCollections] = useState<Collection[] | null>(null);

  useEffect(() => {
    let active = true;
    setCollections(null);
    getUserCollections(username)
      .then((d) => active && setCollections(d.results))
      .catch(() => active && setCollections([]));
    return () => {
      active = false;
    };
  }, [username]);

  if (collections && collections.length === 0) {
    return <Text style={styles.empty}>{tx("No lists yet.", "Aún no hay listas.")}</Text>;
  }

  return (
    <View style={styles.wrap}>
      {(collections ?? []).map((c) => (
        <Pressable
          key={c.id}
          style={styles.row}
          onPress={() => router.push(`/collection/${c.id}`)}
          accessibilityRole="button"
          accessibilityLabel={tx(`Open list ${c.name}`, `Abrir lista ${c.name}`)}
        >
          <View style={styles.cover}>
            {c.cover ? (
              <Image source={{ uri: c.cover }} style={styles.coverImg} />
            ) : (
              <Ionicons name="layers-outline" size={22} color={colors.icon} />
            )}
          </View>
          <View style={styles.meta}>
            <Text style={styles.name} numberOfLines={1}>
              {c.name}
            </Text>
            <Text style={styles.count}>
              {c.route_count} {c.route_count === 1 ? "route" : "routes"}
              {c.is_public === false ? " · Private" : ""}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.icon} />
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
  },
  cover: {
    width: 56,
    height: 56,
    borderRadius: radius.sm,
    backgroundColor: colors.chipBg,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  coverImg: { width: "100%", height: "100%" },
  meta: { flex: 1 },
  name: { fontWeight: "700", color: colors.text, fontSize: 15 },
  count: { color: colors.textMuted, fontSize: 13, marginTop: 2 },
  empty: { textAlign: "center", color: colors.textFaint, marginTop: spacing.xl },
});
