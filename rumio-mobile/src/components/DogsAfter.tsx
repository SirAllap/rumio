import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { dogNames } from "@/lib/dogs";
import { tx } from "@/lib/i18n";
import { afterWalkChecks, carWarning, restTomorrow } from "@/lib/petCare";
import { getPrefs } from "@/lib/prefs";
import { colors, radius, spacing } from "@/lib/theme";
import { getWeather } from "@/lib/weather";

/**
 * After the walk with the dogs: don't leave them in the car if it's warm, check
 * them over (by season) and, after a hot day, something easy tomorrow.
 */
export function DogsAfter({ lat, lng }: { lat: number; lng: number }) {
  const p = getPrefs();
  const [temp, setTemp] = useState<number | null>(null);
  useEffect(() => {
    if (p.dogs <= 0 || !Number.isFinite(lat)) return;
    let alive = true;
    getWeather(lat, lng)
      .then((w) => alive && w && setTemp(w.temperature))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [lat, lng, p.dogs]);
  if (p.dogs <= 0) return null;
  const dogs = p.dogsInfo;
  const who = dogNames(dogs, p.dogs);
  const car = temp != null ? carWarning(temp, dogs) : null;
  const rest = temp != null ? restTomorrow({ tempMax: temp, km: 0, climbM: 0, dogs }) : null;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{tx(`Check ${who}`, `Repaso a ${who}`)}</Text>
      {car ? <Text style={styles.car}>{car}</Text> : null}
      {afterWalkChecks(new Date()).map((c) => (
        <View key={c} style={styles.check}>
          <Ionicons name="paw-outline" size={16} color={colors.primary} />
          <Text style={styles.item}>{c}</Text>
        </View>
      ))}
      {rest ? <Text style={styles.note}>{rest}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl, borderWidth: 1, borderColor: colors.border, gap: 6 },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  car: { fontSize: 13, color: "#b91c1c", fontWeight: "700", lineHeight: 18 },
  check: { flexDirection: "row", gap: 8, alignItems: "center" },
  item: { flex: 1, fontSize: 15, color: colors.text },
  note: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
});
