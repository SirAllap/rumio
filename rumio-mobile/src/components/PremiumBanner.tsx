import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useShowUpsell } from "@/lib/premium";
import { colors, radius, spacing } from "@/lib/theme";

/**
 * "6 months of Premium — free" banner linking to the Premium tab. Renders
 * nothing for users who already have Premium, so they aren't nagged to "get"
 * something they already have.
 */
export function PremiumBanner() {
  const router = useRouter();
  const showUpsell = useShowUpsell();
  if (!showUpsell) return null;
  return (
    <Pressable
      style={styles.banner}
      onPress={() => router.push("/premium")}
      accessibilityRole="button"
      accessibilityLabel="6 months of Rumio Premium, free, no payment"
    >
      <Ionicons name="sparkles" size={20} color={colors.white} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>6 months of Premium — free</Text>
        <Text style={styles.subtitle}>No card, no payment. Tap to see what&apos;s included.</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  title: { color: colors.white, fontWeight: "800", fontSize: 15 },
  subtitle: { color: colors.primarySurface, fontSize: 12, marginTop: 1 },
});
