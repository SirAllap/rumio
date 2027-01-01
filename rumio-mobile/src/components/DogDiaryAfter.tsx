import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { listDiary, STATES, updateEntry, upsertEntry, type DiaryEntry, type DogState } from "@/lib/dogDiary";
import { tx } from "@/lib/i18n";
import { getPrefs } from "@/lib/prefs";
import { colors, radius, spacing } from "@/lib/theme";
import { getWeather } from "@/lib/weather";

export interface OutingFacts {
  /** Stable per outing (route + start time): never two entries for one walk. */
  entryId: string;
  startMs: number;
  routeId?: number | string;
  routeName: string;
  km: number;
  climbM: number;
  durationMin: number;
  lat?: number;
  lng?: number;
}

/**
 * At the end of a walk with the dogs: it's already in their diary; tap how
 * each one ended up (fine / tired / limped) and add a note.
 */
export function DogDiaryAfter(f: OutingFacts) {
  const router = useRouter();
  const dogs = getPrefs().dogsInfo;
  const enough = dogs.length > 0 && f.km >= 0.3;
  const [entry, setEntry] = useState<DiaryEntry | null>(() => listDiary().find((e) => e.id === f.entryId) ?? null);

  useEffect(() => {
    if (!enough) return;
    const existing = listDiary().find((e) => e.id === f.entryId);
    const base: DiaryEntry = existing ?? {
      id: f.entryId,
      date: new Date(f.startMs).toISOString(),
      routeId: f.routeId,
      routeName: f.routeName,
      km: Math.round(f.km * 10) / 10,
      climbM: Math.round(f.climbM),
      durationMin: Math.round(f.durationMin),
      tempC: null,
      dogIds: dogs.map((d) => d.id),
      state: {},
      note: "",
    };
    // Keep the latest numbers if the summary updates (e.g. resumed walk).
    upsertEntry({ ...base, km: Math.round(f.km * 10) / 10, climbM: Math.round(f.climbM), durationMin: Math.round(f.durationMin) });
    let alive = true;
    if (base.tempC == null && f.lat != null && f.lng != null) {
      getWeather(f.lat, f.lng)
        .then((w) => {
          if (!w) return;
          updateEntry(f.entryId, { tempC: Math.round(w.temperature) });
          if (alive) setEntry(listDiary().find((e) => e.id === f.entryId) ?? null);
        })
        .catch(() => undefined);
    }
    Promise.resolve().then(() => alive && setEntry(listDiary().find((e) => e.id === f.entryId) ?? null));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f.entryId, enough, f.km]);

  if (!enough || !entry) return null;

  function setState(dogId: string, st: DogState) {
    const cur = entry!.state[dogId];
    const state = { ...entry!.state };
    if (cur === st) delete state[dogId];
    else state[dogId] = st;
    updateEntry(entry!.id, { state });
    setEntry({ ...entry!, state });
  }
  function toggleDog(dogId: string) {
    const dogIds = entry!.dogIds.includes(dogId) ? entry!.dogIds.filter((d) => d !== dogId) : [...entry!.dogIds, dogId];
    updateEntry(entry!.id, { dogIds });
    setEntry({ ...entry!, dogIds });
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{tx("Saved in their diary", "Guardado en su diario")}</Text>
      <Text style={styles.sub}>{tx("How did each one end up?", "¿Cómo ha acabado cada uno?")}</Text>
      {dogs.map((d, i) => {
        const came = entry.dogIds.includes(d.id);
        return (
          <View key={d.id} style={styles.dog}>
            <Pressable style={styles.who} onPress={() => toggleDog(d.id)} accessibilityRole="checkbox" accessibilityState={{ checked: came }} hitSlop={6}>
              <Ionicons name={came ? "checkbox" : "square-outline"} size={22} color={colors.primary} />
              <Text style={[styles.name, !came && styles.absent]}>
                {d.name || tx(`Dog ${i + 1}`, `Perro ${i + 1}`)}
              </Text>
            </Pressable>
            {came ? (
              <View style={styles.states}>
                {STATES.map((s) => {
                  const on = entry.state[d.id] === s.value;
                  return (
                    <Pressable key={s.value} onPress={() => setState(d.id, s.value)} style={[styles.chip, on && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
                      <Text style={[styles.chipText, on && styles.chipTextOn]}>
                        {s.label()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        );
      })}
      <TextInput
        style={styles.input}
        placeholder={tx("Note (water, heat, anything to remember)…", "Nota (agua, calor, algo a recordar)…")}
        placeholderTextColor={colors.textFaint}
        value={entry.note}
        onChangeText={(note) => {
          setEntry({ ...entry, note });
          updateEntry(entry.id, { note: note.slice(0, 500) });
        }}
        multiline
      />
      <Pressable onPress={() => router.push("/dog-diary")} accessibilityRole="link">
        <Text style={styles.link}>{tx("See their diary and stats", "Ver su diario y estadísticas")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, gap: 8 },
  title: { fontSize: 15, fontWeight: "800", color: colors.text },
  sub: { fontSize: 13, color: colors.textMuted },
  dog: { gap: 6 },
  who: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { fontSize: 15, fontWeight: "800", color: colors.text },
  absent: { color: colors.textFaint },
  states: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 14, fontWeight: "700", color: colors.text },
  chipTextOn: { color: colors.white },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 8, minHeight: 40, color: colors.text, fontSize: 13 },
  link: { fontSize: 15, fontWeight: "800", color: colors.primary },
});
