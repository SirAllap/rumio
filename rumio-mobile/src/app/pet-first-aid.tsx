import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { VetNearby } from "@/components/VetNearby";
import { useDark } from "@/lib/darkFlag";
import { tx, useLang } from "@/lib/i18n";
import { firstAid, kitList } from "@/lib/petCare";
import { colors, radius, spacing } from "@/lib/theme";

/**
 * First aid for dogs on the trail: works with no signal (it's all in the app).
 * Plus the kit to carry and, if there's a location, the nearest vets.
 */
export default function PetFirstAidScreen() {
  useLang();
  useDark();
  const router = useRouter();
  const cards = firstAid();
  const [open, setOpen] = useState<string | null>(null);
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    let alive = true;
    Location.getLastKnownPositionAsync()
      .then((p) => alive && p && setPos({ lat: p.coords.latitude, lng: p.coords.longitude }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.warn}>
        <Text style={styles.warnText}>
          {tx(
            "This guide doesn't replace the vet: it helps you act while you get there. If in doubt, call.",
            "Esta guía no sustituye al veterinario: te ayuda a actuar mientras llegas. Ante la duda, llama.",
          )}
        </Text>
      </View>
      <Pressable style={styles.lost} onPress={() => router.push("/lost-dog")} accessibilityRole="button">
        <Text style={styles.lostText}>🆘 {tx("Lost dog? What to do now", "¿Perro perdido? Qué hacer ya")}</Text>
      </Pressable>
      {cards.map((c) => {
        const isOpen = open === c.id;
        return (
          <View key={c.id} style={styles.card}>
            <Pressable onPress={() => setOpen(isOpen ? null : c.id)} accessibilityRole="button" accessibilityState={{ expanded: isOpen }}>
              <Text style={styles.cardTitle}>
                {isOpen ? "▾" : "▸"} {c.title}
              </Text>
              <Text style={styles.signs}>{c.signs}</Text>
            </Pressable>
            {isOpen && (
              <View style={{ gap: 6, marginTop: 6 }}>
                {c.steps.map((s, i) => (
                  <View key={i} style={styles.step}>
                    <Text style={styles.stepN}>{i + 1}</Text>
                    <Text style={styles.stepText}>{s}</Text>
                  </View>
                ))}
                {c.never ? <Text style={styles.never}>⛔ {c.never}</Text> : null}
              </View>
            )}
          </View>
        );
      })}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>🎒 {tx("Dog first-aid kit", "Botiquín para ellos")}</Text>
        {kitList().map((k) => (
          <Text key={k} style={styles.kit}>
            • {k}
          </Text>
        ))}
      </View>

      {pos ? (
        <View style={styles.card}>
          <VetNearby lat={pos.lat} lng={pos.lng} auto={false} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  lost: { backgroundColor: colors.surface, borderWidth: 1, borderColor: "#fca5a5", borderRadius: radius.md, padding: 12 },
  lostText: { fontSize: 14, fontWeight: "800", color: "#b91c1c" },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, gap: 12, paddingBottom: 40 },
  warn: { backgroundColor: "#fffbeb", borderColor: "#fcd34d", borderWidth: 1, borderRadius: radius.lg, padding: 12 },
  warnText: { color: "#92400e", fontSize: 13, fontWeight: "600" },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 2 },
  cardTitle: { fontSize: 16, fontWeight: "800", color: colors.text },
  signs: { fontSize: 13, color: colors.textMuted, marginTop: 4, lineHeight: 18 },
  step: { flexDirection: "row", gap: 10 },
  stepN: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.primarySurface, color: colors.primary, textAlign: "center", fontWeight: "800", fontSize: 12, lineHeight: 20 },
  stepText: { flex: 1, fontSize: 14, color: colors.text, lineHeight: 20 },
  never: { fontSize: 13, color: "#b91c1c", fontWeight: "700", marginTop: 4 },
  kit: { fontSize: 14, color: colors.text, lineHeight: 22 },
});
