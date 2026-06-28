import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/lib/theme";

export interface AvatarProps {
  uri?: string | null;
  name?: string;
  size?: number;
}

/** Circular avatar with image, falling back to the first initial. */
export function Avatar({ uri, name, size = 44 }: AvatarProps) {
  const initial = (name ?? "?").charAt(0).toUpperCase();
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={styles.img} contentFit="cover" />
      ) : (
        <Text style={[styles.initial, { fontSize: size * 0.4 }]}>{initial}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    backgroundColor: colors.primarySurface,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  img: { width: "100%", height: "100%" },
  initial: { fontWeight: "800", color: colors.primary },
});
