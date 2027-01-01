import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

import { dayName, fromIso } from "@/lib/pickForDay";
import { colors, radius } from "@/lib/theme";
import { weatherDescription, weatherIcon } from "@/lib/weather";
import type { DayForecast } from "@/lib/weekend";

/** Pick a day, seeing the weather of each one. */
export function DayStrip({
  days,
  value,
  onChange,
  forecast,
  now,
}: {
  days: string[];
  value: string;
  onChange: (iso: string) => void;
  forecast?: DayForecast[];
  now: Date;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {days.map((iso) => {
        const f = forecast?.find((d) => d.date === iso);
        const on = iso === value;
        const weekend = [0, 6].includes(fromIso(iso).getDay());
        const ink = on ? colors.onInk : colors.text;
        return (
          <Pressable
            key={iso}
            onPress={() => onChange(iso)}
            style={({ pressed }) => [
              styles.day,
              { backgroundColor: on ? colors.ink : colors.surface, borderColor: on ? colors.ink : weekend ? colors.borderStrong : colors.border },
              pressed && { opacity: 0.8 },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${dayName(iso, now)} ${Number(iso.slice(8))}${f ? `, ${weatherDescription(f.code)}, ${Math.round(f.tMax)}°` : ""}`}
          >
            <Text style={[styles.name, { color: on ? colors.onInk : colors.textMuted }]}>{dayName(iso, now, "short")}</Text>
            <Text style={[styles.num, { color: ink }]}>{Number(iso.slice(8))}</Text>
            {f ? (
              <>
                <Ionicons name={weatherIcon(f.code) as keyof typeof Ionicons.glyphMap} size={17} color={ink} />
                <Text style={[styles.temp, { color: ink }]}>{Math.round(f.tMax)}°</Text>
              </>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingHorizontal: 16 },
  day: { width: 56, minHeight: 64, paddingVertical: 9, borderRadius: radius.lg, borderWidth: 1, alignItems: "center", justifyContent: "center", gap: 2 },
  name: { fontSize: 12, fontWeight: "600" },
  num: { fontSize: 18, fontWeight: "800" },
  temp: { fontSize: 13, fontWeight: "700" },
});
