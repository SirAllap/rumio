import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Screen } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { usePremium } from "@/lib/premium";
import { colors, radius, spacing, typography } from "@/lib/theme";

// What Premium unlocks. Shown as a clean checklist so it's obvious these are
// included — for free — during the launch offer, not things to buy.
const FEATURES: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string }[] = [
  {
    icon: "navigate",
    title: "Turn-by-turn navigation",
    subtitle: "A live direction arrow, distance remaining, and off-route alerts on any trail.",
  },
  {
    icon: "cloud-download",
    title: "Offline maps",
    subtitle: "Download routes before you go and keep navigating with no signal.",
  },
  {
    icon: "share-social",
    title: "Live tracking",
    subtitle: "Share a live map link so friends and family can follow your outing.",
  },
  {
    icon: "shield-checkmark",
    title: "Peace of mind",
    subtitle: "Stay oriented and keep your people informed, near or far.",
  },
];

export default function PremiumScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const isPremium = usePremium();

  return (
    <Screen scroll surface contentStyle={{ paddingBottom: spacing.xxl }}>
      {/* Hero — leads with FREE so there's no doubt the 6 months cost nothing. */}
      <View style={[styles.hero, { paddingTop: insets.top + spacing.xxl }]}>
        <View style={styles.freePill}>
          <Ionicons name="sparkles" size={14} color={colors.primary} />
          <Text style={styles.freePillText}>LAUNCH GIFT</Text>
        </View>
        <Text style={styles.heroTitle}>6 months of Premium,{"\n"}completely free</Text>
        <Text style={styles.heroSubtitle}>
          No payment. No card. Nothing to buy. Every paid feature is unlocked for your
          first 6 months — our gift for joining Rumio early.
        </Text>
      </View>

      {/* Entitlement state */}
      {isPremium ? (
        <View style={styles.activeCard}>
          <View style={styles.activeIcon}>
            <Ionicons name="checkmark-circle" size={28} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.activeTitle}>Premium is active</Text>
            <Text style={styles.activeSubtitle}>
              Every feature below is unlocked on your account — free, no payment needed.
            </Text>
          </View>
        </View>
      ) : !user ? (
        <View style={styles.cta}>
          <Button
            title="Create a free account"
            onPress={() => router.push("/register")}
            size="lg"
            fullWidth
          />
          <Text style={styles.ctaNote}>
            Your 6 months of Premium are added automatically — no payment step.
          </Text>
        </View>
      ) : (
        <View style={styles.cta}>
          <Button
            title="Refresh my status"
            onPress={() => void refreshUser()}
            size="lg"
            fullWidth
          />
          <Text style={styles.ctaNote}>
            Your launch Premium is being rolled out. Pull to refresh if it isn&apos;t
            active yet.
          </Text>
        </View>
      )}

      {/* What's included */}
      <Text style={styles.sectionTitle}>What&apos;s included</Text>
      <View style={styles.features}>
        {FEATURES.map((f) => (
          <View key={f.title} style={styles.featureRow}>
            <View style={styles.featureIcon}>
              <Ionicons name={f.icon} size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.featureTitle}>{f.title}</Text>
              <Text style={styles.featureSubtitle}>{f.subtitle}</Text>
            </View>
            <Ionicons name="checkmark" size={20} color={colors.primaryStrong} />
          </View>
        ))}
      </View>

      <Text style={styles.legal}>
        This is a free launch offer — no payment is required and nothing renews. Paid
        plans may arrive later; if they do, we&apos;ll let you know well in advance and
        you&apos;ll never be charged without opting in.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxl,
    borderBottomLeftRadius: radius.xl,
    borderBottomRightRadius: radius.xl,
    gap: spacing.md,
  },
  freePill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: spacing.xs,
    backgroundColor: colors.white,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
  },
  freePillText: { color: colors.primary, fontWeight: "800", fontSize: 12, letterSpacing: 0.5 },
  heroTitle: { fontSize: 28, fontWeight: "800", color: colors.white, marginTop: spacing.sm },
  heroSubtitle: { fontSize: 15, lineHeight: 21, color: colors.primarySurface },
  activeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    marginHorizontal: spacing.xl,
    marginTop: spacing.xl,
    padding: spacing.lg,
    backgroundColor: colors.primarySurfaceFaint,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  activeIcon: { alignItems: "center", justifyContent: "center" },
  activeTitle: { ...typography.cardTitle, color: colors.primary },
  activeSubtitle: { ...typography.caption, marginTop: 2 },
  cta: { paddingHorizontal: spacing.xl, marginTop: spacing.xl, gap: spacing.sm },
  ctaNote: { ...typography.caption, textAlign: "center" },
  sectionTitle: {
    ...typography.title,
    paddingHorizontal: spacing.xl,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm,
  },
  features: { paddingHorizontal: spacing.xl, gap: spacing.md },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  featureIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySurfaceFaint,
    alignItems: "center",
    justifyContent: "center",
  },
  featureTitle: { ...typography.cardTitle },
  featureSubtitle: { ...typography.caption, marginTop: 2 },
  legal: {
    ...typography.captionSm,
    paddingHorizontal: spacing.xl,
    marginTop: spacing.xxl,
    lineHeight: 17,
  },
});
