import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Badge, Button, Card, Screen } from "@/components/ui";
import { colors, radius, spacing, typography } from "@/lib/theme";

// Premium feature highlights, shown as a swipeable carousel like Wikiloc's
// upsell. Each slide pairs an illustrative icon with a short pitch.
const FEATURES: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string }[] = [
  {
    icon: "navigate",
    title: "Turn-by-turn Navigation",
    subtitle:
      "Follow any trail with a live direction arrow, distance remaining, and off-route alerts.",
  },
  {
    icon: "cloud-download",
    title: "Offline Maps",
    subtitle:
      "Download routes before you go and keep navigating with no signal — wherever the trail leads.",
  },
  {
    icon: "share-social",
    title: "Live Tracking",
    subtitle:
      "Share a live map link so friends and family can follow your activity in real time.",
  },
  {
    icon: "shield-checkmark",
    title: "Peace of mind",
    subtitle:
      "Stay oriented and keep your people informed on every outing, near or far.",
  },
];

const PLANS = [
  { id: "year", label: "1 Year", price: "€19.99", perMonth: "€1.67/month", highlight: true },
  { id: "quarter", label: "3 months", price: "€9.99", perMonth: "€3.33/month", highlight: false },
];

export default function PremiumScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [slide, setSlide] = useState(0);

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== slide) setSlide(next);
  }

  function startTrial() {
    Alert.alert(
      "Coming soon",
      "Rumio Premium isn't available to purchase yet. Hang tight — it's on the way!",
    );
  }

  return (
    <Screen scroll contentStyle={{ paddingBottom: spacing.xxl }}>
      <Text style={[styles.heroTitle, { paddingTop: insets.top + spacing.xl }]}>
        Get Rumio Premium
      </Text>

      <FlatList
        data={FEATURES}
        keyExtractor={(f) => f.title}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width }]}>
            <View style={styles.slideIcon}>
              <Ionicons name={item.icon} size={56} color={colors.primary} />
            </View>
            <Text style={styles.slideTitle}>{item.title}</Text>
            <Text style={styles.slideSubtitle}>{item.subtitle}</Text>
          </View>
        )}
      />

      <View style={styles.dots}>
        {FEATURES.map((f, i) => (
          <View
            key={f.title}
            style={[styles.dot, i === slide && styles.dotActive]}
          />
        ))}
      </View>

      <View style={styles.plans}>
        {PLANS.map((p) => (
          <View key={p.id} style={styles.planWrap}>
            {p.highlight && (
              <View style={styles.saveBadge}>
                <Badge label="SAVE 50%" tone="primary" />
              </View>
            )}
            <Card
              elevated={p.highlight}
              style={[styles.planCard, p.highlight && styles.planCardActive]}
            >
              <Text style={styles.planLabel}>{p.label}</Text>
              <Text style={[styles.planPrice, p.highlight && styles.planPriceActive]}>
                {p.price}
              </Text>
              <Text style={styles.planPerMonth}>{p.perMonth}</Text>
            </Card>
          </View>
        ))}
      </View>

      <View style={styles.cta}>
        <Button title="Try it FREE for 6 months" onPress={startTrial} size="lg" fullWidth />
        <Text style={styles.launchOffer}>Limited-time launch offer</Text>
      </View>

      <Text style={styles.legal}>
        Recurring billing, cancel anytime. You have full control over the status of
        your subscription. Payment is charged at confirmation of purchase or at the
        end of the trial period if applicable. Rumio Premium subscriptions
        automatically renew unless you cancel at least 24 hours before the renewal
        date. You can manage your subscription from your app store account settings
        or from Profile → Settings.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroTitle: {
    ...typography.h1,
    fontSize: 26,
    textAlign: "center",
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.lg,
  },
  slide: {
    alignItems: "center",
    paddingHorizontal: spacing.xxl,
    gap: spacing.lg,
  },
  slideIcon: {
    width: 120,
    height: 120,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySurfaceFaint,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  slideTitle: { ...typography.h2, textAlign: "center" },
  slideSubtitle: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    gap: spacing.sm,
    marginTop: spacing.xl,
    marginBottom: spacing.xl,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
  dotActive: { backgroundColor: colors.primary, width: 20 },
  plans: {
    flexDirection: "row",
    gap: spacing.lg,
    paddingHorizontal: spacing.xl,
  },
  planWrap: { flex: 1, justifyContent: "flex-end" },
  saveBadge: { alignItems: "center", marginBottom: spacing.sm },
  planCard: { alignItems: "center", paddingVertical: spacing.xl },
  planCardActive: {
    borderColor: colors.primary,
    borderWidth: 2,
    backgroundColor: colors.primarySurfaceFaint,
  },
  planLabel: { ...typography.cardTitle, marginBottom: spacing.sm },
  planPrice: { fontSize: 26, fontWeight: "800", color: colors.textMuted },
  planPriceActive: { color: colors.text },
  planPerMonth: { ...typography.caption, marginTop: spacing.xs },
  cta: { paddingHorizontal: spacing.xl, marginTop: spacing.xxl },
  launchOffer: {
    ...typography.caption,
    color: colors.primary,
    textAlign: "center",
    fontWeight: "700",
    marginTop: spacing.sm,
  },
  legal: {
    ...typography.captionSm,
    paddingHorizontal: spacing.xl,
    marginTop: spacing.xl,
    lineHeight: 17,
  },
});
