import { Ionicons } from "@expo/vector-icons";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { HEAT_COLORS, heatLabel } from "@/components/DogDayCard";
import { tx } from "@/lib/i18n";
import type { HeatLevel } from "@/lib/petCare";
import { colors, getBrandText } from "@/lib/theme";
import { type HourlyPoint, weatherDescription, weatherIcon } from "@/lib/weather";

/** The walk hour by hour. With dogs, how each hour is for them. */
export function HourStrip({ hours, heat }: { hours: HourlyPoint[]; heat?: { time: string; level: HeatLevel }[] }) {
  if (hours.length < 2) return null;
  // Only worth a word when some hour isn't fine for them.
  const dogs = heat?.some((h) => h.level !== "ok") ? heat : undefined;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.strip}>
        {hours.map((h) => {
          const level = dogs?.find((x) => x.time === h.time)?.level;
          return (
            <View
              key={h.time}
              style={styles.cell}
              accessible
              accessibilityLabel={`${h.time.slice(11, 16)}, ${Math.round(h.temperature)}°, ${weatherDescription(h.weathercode)}, ${tx("rain", "lluvia")} ${h.precipitationProbability} %${level ? `, ${tx("dogs", "perros")}: ${heatLabel(level)}` : ""}`}
            >
              <Text style={styles.time}>{h.time.slice(11, 16).replace(/^0/, "")}</Text>
              <Ionicons name={weatherIcon(h.weathercode) as keyof typeof Ionicons.glyphMap} size={22} color={getBrandText()} />
              <Text style={styles.temp}>{Math.round(h.temperature)}°</Text>
              <Text style={styles.small}>{h.precipitationProbability} %</Text>
              {level ? (
                <View style={styles.dog}>
                  <Ionicons name="paw" size={12} color={HEAT_COLORS[level]} />
                  <Text style={styles.small}>{heatLabel(level)}</Text>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: "row", gap: 4 },
  cell: { minWidth: 62, alignItems: "center", gap: 3, paddingVertical: 4 },
  time: { fontSize: 14, color: colors.textMuted },
  temp: { fontSize: 16, fontWeight: "700", color: colors.text },
  small: { fontSize: 13, color: colors.textMuted },
  dog: { flexDirection: "row", alignItems: "center", gap: 3 },
});
