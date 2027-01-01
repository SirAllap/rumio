import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Screen } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { tx } from "@/lib/i18n";
import { usePremium } from "@/lib/premium";
import { colors, radius, spacing, typography } from "@/lib/theme";

// What Premium unlocks. Shown as a clean checklist so it's obvious these are
// included — for free — during the launch offer, not things to buy.
const features = (): { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string }[] => [
  {
    icon: "navigate",
    title: tx("Turn-by-turn navigation", "Guía paso a paso"),
    subtitle: tx("A live direction arrow, distance remaining, and off-route alerts on any trail.", "Flecha de dirección, lo que queda y avisos si te sales, en cualquier ruta."),
  },
  {
    icon: "cloud-download",
    title: tx("Offline maps", "Mapas sin cobertura"),
    subtitle: tx("Download routes before you go and keep navigating with no signal.", "Descarga la ruta antes de salir y síguela sin señal."),
  },
  {
    icon: "share-social",
    title: tx("Live tracking", "Ubicación en directo"),
    subtitle: tx("Share a live map link so friends and family can follow your outing.", "Comparte un enlace para que os sigan en el mapa."),
  },
  {
    icon: "shield-checkmark",
    title: tx("Peace of mind", "Tranquilidad"),
    subtitle: tx("Stay oriented and keep your people informed, near or far.", "Oriéntate y ten a los tuyos informados."),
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
          <Text style={styles.freePillText}>
          {tx("LAUNCH GIFT", "REGALO DE LANZAMIENTO")}
        </Text>
        </View>
        <Text style={styles.heroTitle}>{tx("6 months of Premium, completely free", "6 meses de Premium, gratis")}</Text>
        <Text style={styles.heroSubtitle}>
          {tx("No payment. No card. Nothing to buy. Every paid feature is unlocked for your first 6 months — our gift for joining Rumio early.", "Sin pagar y sin tarjeta. Todo lo de Premium está abierto durante tus primeros 6 meses.")}
        </Text>
      </View>

      {/* Entitlement state */}
      {isPremium ? (
        <View style={styles.activeCard}>
          <View style={styles.activeIcon}>
            <Ionicons name="checkmark-circle" size={28} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.activeTitle}>
          {tx("Premium is active", "Premium activo")}
        </Text>
            <Text style={styles.activeSubtitle}>
          {tx("Every feature below is unlocked on your account — free, no payment needed.", "Tienes todo lo de abajo, gratis.")}
        </Text>
          </View>
        </View>
      ) : !user ? (
        <View style={styles.cta}>
          <Button
            title={tx("Create a free account", "Crear cuenta gratis")}
            onPress={() => router.push("/register")}
            size="lg"
            fullWidth
          />
          <Text style={styles.ctaNote}>
          {tx("Your 6 months of Premium are added automatically — no payment step.", "Tus 6 meses de Premium se añaden solos.")}
        </Text>
        </View>
      ) : (
        <View style={styles.cta}>
          <Button
            title={tx("Check again", "Comprobar otra vez")}
            onPress={() => void refreshUser()}
            size="lg"
            fullWidth
          />
          <Text style={styles.ctaNote}>
          {tx("Your launch Premium is being rolled out. Pull to refresh if it isn't active yet.", "Tu Premium se está activando. Si aún no aparece, vuelve a comprobarlo.")}
        </Text>
        </View>
      )}

      {/* What's included */}
      <Text style={styles.sectionTitle}>
          {tx("What's included", "Qué incluye")}
        </Text>
      <View style={styles.features}>
        {features().map((f) => (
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
          {tx("This is a free launch offer — no payment is required and nothing renews. Paid plans may arrive later; if they do, we'll let you know well in advance and you'll never be charged without opting in.", "Es una oferta de lanzamiento: no se paga ni se renueva nada. Si algún día hay planes de pago, te avisaremos con tiempo y nunca se te cobrará sin que lo elijas.")}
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
