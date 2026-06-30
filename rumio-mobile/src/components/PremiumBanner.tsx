import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text } from "react-native";

import { colors, radius, spacing } from "@/lib/theme";

/** "Try Rumio Premium for FREE" banner linking to the Premium tab. */
export function PremiumBanner() {
  const router = useRouter();
  return (
    <Pressable
      style={styles.banner}
      onPress={() => router.push("/premium")}
      accessibilityRole="button"
      accessibilityLabel="Try Rumio Premium free for 6 months"
    >
      <Ionicons name="sparkles" size={18} color={colors.white} />
      <Text style={styles.text}>Try Rumio Premium — 6 months FREE</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  text: { color: colors.white, fontWeight: "800", fontSize: 16 },
});
