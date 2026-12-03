import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { useAdFree } from "@/lib/premium";
import { colors, radius, shadows, spacing } from "@/lib/theme";
import { tx } from "@/lib/i18n";

/**
 * "Promoted" sponsor row, Wikiloc-style — a horizontally scrolling strip of
 * paid partner placements (tourism boards, gear shops, lodges) above the trail
 * feed. This is house-managed sponsored inventory (distinct from AdMob): it
 * monetizes without a third-party SDK and is clearly labelled "Promoted" for
 * disclosure. Hidden for Premium members.
 *
 * Entries are static for now; a `/api/promotions` feed can replace `SPONSORS`
 * later without touching the UI.
 */
type Sponsor = {
  id: string;
  name: string;
  tagline: string;
  image: string;
  url: string;
};

const SPONSORS: Sponsor[] = [
  {
    id: "sierra",
    name: "Sierra Outdoor Co.",
    tagline: "Trail gear · 15% off",
    image:
      "https://images.unsplash.com/photo-1551632811-561732d1e306?auto=format&fit=crop&w=400&q=60",
    url: "https://rumio-blush.vercel.app/partners/sierra",
  },
  {
    id: "alpine",
    name: "Alpine Lodges",
    tagline: "Stay near the trailhead",
    image:
      "https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=400&q=60",
    url: "https://rumio-blush.vercel.app/partners/alpine",
  },
  {
    id: "tourism",
    name: "Visit the Pyrenees",
    tagline: "Featured routes",
    image:
      "https://images.unsplash.com/photo-1454496522488-7a8e488e8606?auto=format&fit=crop&w=400&q=60",
    url: "https://rumio-blush.vercel.app/partners/pyrenees",
  },
];

export function SponsoredRow() {
  const isPremium = useAdFree();
  if (isPremium) return null;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>{tx("Promoted", "Destacado")}</Text>
        <Text style={styles.disclosure}>{tx("Sponsored", "Patrocinado")}</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {SPONSORS.map((s) => (
          <Pressable
            key={s.id}
            style={styles.card}
            onPress={() => Linking.openURL(s.url).catch(() => {})}
            accessibilityRole="link"
            accessibilityLabel={tx(`Promoted: ${s.name}, ${s.tagline}`, `Destacado: ${s.name}, ${s.tagline}`)}
          >
            <Image source={{ uri: s.image }} style={styles.image} contentFit="cover" />
            <View style={styles.cardBody}>
              <Text style={styles.name} numberOfLines={1}>
                {s.name}
              </Text>
              <Text style={styles.tagline} numberOfLines={1}>
                {s.tagline}
              </Text>
            </View>
            <View style={styles.adTag}>
              <Text style={styles.adTagText}>Ad</Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={16}
              color={colors.icon}
              style={styles.chevron}
            />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: spacing.lg },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  heading: { fontSize: 13, fontWeight: "800", color: colors.textMuted, letterSpacing: 0.3 },
  disclosure: { fontSize: 11, color: colors.textFaint, fontWeight: "600" },
  scroll: { gap: spacing.md, paddingRight: spacing.xl },
  card: {
    width: 230,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.md,
    ...shadows.card,
  },
  image: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.thumb },
  cardBody: { flex: 1 },
  name: { fontSize: 14, fontWeight: "700", color: colors.text },
  tagline: { fontSize: 12, color: colors.textMuted, marginTop: 1 },
  adTag: {
    position: "absolute",
    top: 6,
    right: 6,
    backgroundColor: colors.chipBg,
    borderRadius: radius.sm,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  adTagText: { fontSize: 9, fontWeight: "800", color: colors.textFaint },
  chevron: { marginLeft: -spacing.xs },
});
