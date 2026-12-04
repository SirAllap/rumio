import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { comfortHint, deleteEntry, dogStats, listDiary, STATES, updateEntry, type DiaryEntry, type DogState } from "@/lib/dogDiary";
import { useDark } from "@/lib/darkFlag";
import { tx, useLang } from "@/lib/i18n";
import { getPrefs, updatePrefs } from "@/lib/prefs";
import { colors, radius, spacing } from "@/lib/theme";

const k1 = (n: number) => n.toFixed(1).replace(".", tx(".", ","));

function dateLabel(iso: string): string {
  return new Date(iso).toLocaleDateString(tx("en-GB", "es-ES"), { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/** Each dog's outings, how they ended up, and their numbers. Only on the phone. */
export default function DogDiaryScreen() {
  useLang();
  useDark();
  const router = useRouter();
  const [dogs, setDogs] = useState(() => getPrefs().dogsInfo);
  const [entries, setEntries] = useState<DiaryEntry[]>(() => listDiary());
  const [sel, setSel] = useState<string | null>(() => getPrefs().dogsInfo[0]?.id ?? null);
  const [editing, setEditing] = useState<string | null>(null);

  if (!dogs.length) {
    return (
      <View style={[styles.container, styles.empty]}>
        <Text style={styles.emptyText}>{tx("Add your dogs first.", "Primero añade tus perros.")}</Text>
        <Pressable style={styles.btn} onPress={() => router.push("/dogs")} accessibilityRole="button">
          <Text style={styles.btnText}>{tx("Your dogs", "Tus perros")}</Text>
        </Pressable>
      </View>
    );
  }

  const dog = dogs.find((d) => d.id === sel) ?? dogs[0];
  const st = dogStats(entries, dog.id);
  const hint = comfortHint(dog, entries);
  const mine = entries.filter((e) => e.dogIds.includes(dog.id));

  function applyComfort(km: number) {
    const next = dogs.map((d) => (d.id === dog.id ? { ...d, comfortKm: km } : d));
    updatePrefs({ dogsInfo: next });
    setDogs(next);
  }
  function setState(e: DiaryEntry, s: DogState) {
    const state = { ...e.state };
    if (state[dog.id] === s) delete state[dog.id];
    else state[dog.id] = s;
    setEntries(updateEntry(e.id, { state }));
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {dogs.length > 1 ? (
        <View style={styles.tabs}>
          {dogs.map((d, i) => (
            <Pressable key={d.id} onPress={() => setSel(d.id)} style={[styles.tab, d.id === dog.id && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: d.id === dog.id }}>
              <Text style={[styles.tabText, d.id === dog.id && styles.tabTextOn]}>{d.name || tx(`Dog ${i + 1}`, `Perro ${i + 1}`)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.stats}>
        <Stat value={String(st.outings)} label={tx("outings", "salidas")} />
        <Stat value={k1(st.km)} label={tx("km in total", "km en total")} />
        <Stat value={k1(st.avgKm)} label={tx("km average", "km de media")} />
        <Stat value={k1(st.longestKm)} label={tx("km longest", "km la más larga")} />
      </View>
      {st.tired || st.limp ? (
        <Text style={styles.note}>
          {[st.tired ? tx(`Tired ${st.tired}×`, `Cansado ${st.tired} ${st.tired > 1 ? "veces" : "vez"}`) : "", st.limp ? tx(`limped ${st.limp}×`, `cojeó ${st.limp} ${st.limp > 1 ? "veces" : "vez"}`) : ""].filter(Boolean).join(" · ")}
        </Text>
      ) : null}
      {hint ? (
        <View style={styles.hint}>
          <Text style={styles.hintText}>🦵 {hint.text}</Text>
          <Pressable style={styles.btn} onPress={() => applyComfort(hint.km)} accessibilityRole="button">
            <Text style={styles.btnText}>{tx(`Use ${hint.km} km`, `Usar ${hint.km} km`)}</Text>
          </Pressable>
        </View>
      ) : st.outings > 0 && st.outings < 3 ? (
        <Text style={styles.note}>{tx("After 3 outings with how they ended up, I'll suggest a comfortable distance.", "Con 3 salidas marcando cómo acabó, te sugiero su distancia cómoda.")}</Text>
      ) : null}

      <Text style={styles.section}>{tx("Outings", "Salidas")}</Text>
      {!mine.length ? (
        <Text style={styles.note}>
          {tx("When you finish a route with them, it's saved here by itself.", "Cuando termines una ruta con ellos, se guarda aquí sola.")}
        </Text>
      ) : null}
      {mine.map((e) => {
        const s = e.state[dog.id];
        const info = STATES.find((x) => x.value === s);
        const open = editing === e.id;
        return (
          <View key={e.id} style={styles.card}>
            <Pressable onPress={() => setEditing(open ? null : e.id)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
              <Text style={styles.date}>{dateLabel(e.date)}</Text>
              <Text style={styles.route} numberOfLines={2}>
                {e.routeName || tx("Walk", "Salida")}
              </Text>
              <Text style={styles.facts}>
                {k1(e.km)} km · +{e.climbM} m · {Math.floor(e.durationMin / 60)} h {String(Math.round(e.durationMin % 60)).padStart(2, "0")}
                {e.tempC != null ? ` · ${e.tempC} °C` : ""}
                {info ? ` · ${info.icon} ${info.label()}` : ""}
              </Text>
              {e.note && !open ? <Text style={styles.noteLine}>“{e.note}”</Text> : null}
            </Pressable>
            {open ? (
              <View style={{ gap: 8, marginTop: 6 }}>
                <View style={styles.chips}>
                  {STATES.map((x) => (
                    <Pressable key={x.value} onPress={() => setState(e, x.value)} style={[styles.chip, s === x.value && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: s === x.value }}>
                      <Text style={[styles.chipText, s === x.value && styles.chipTextOn]}>
                        {x.icon} {x.label()}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  style={styles.input}
                  multiline
                  placeholder={tx("Notes…", "Notas…")}
                  placeholderTextColor={colors.textFaint}
                  defaultValue={e.note}
                  onChangeText={(note) => updateEntry(e.id, { note: note.slice(0, 500) })}
                  onBlur={() => setEntries(listDiary())}
                />
                <Pressable onPress={() => setEntries(deleteEntry(e.id))} accessibilityRole="button">
                  <Text style={styles.del}>{tx("Delete this outing", "Borrar esta salida")}</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        );
      })}

      <Pressable style={styles.lost} onPress={() => router.push("/lost-dog")} accessibilityRole="button">
        <Text style={styles.lostText}>🆘 {tx("Lost dog? What to do now", "¿Perro perdido? Qué hacer ya")}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, gap: spacing.md, paddingBottom: 48 },
  empty: { alignItems: "center", justifyContent: "center", gap: 12, padding: spacing.xl },
  emptyText: { fontSize: 15, color: colors.text },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tab: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: colors.surface },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontSize: 14, fontWeight: "700", color: colors.text },
  tabTextOn: { color: colors.white },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  stat: { flexGrow: 1, flexBasis: "22%", minWidth: 72, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 10, alignItems: "center" },
  statValue: { fontSize: 20, fontWeight: "900", color: colors.text },
  statLabel: { fontSize: 11, color: colors.textMuted, textAlign: "center" },
  note: { fontSize: 13, color: colors.textMuted },
  hint: { backgroundColor: colors.primarySurface, borderRadius: radius.md, padding: 12, gap: 8 },
  hintText: { fontSize: 13, color: colors.text, lineHeight: 18 },
  btn: { alignSelf: "flex-start", backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 8 },
  btnText: { color: colors.white, fontWeight: "800", fontSize: 13 },
  section: { fontSize: 12, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.6, marginTop: 6 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border },
  date: { fontSize: 12, color: colors.textMuted, fontWeight: "700", textTransform: "capitalize" },
  route: { fontSize: 15, fontWeight: "800", color: colors.text, marginTop: 2 },
  facts: { fontSize: 13, color: colors.text, marginTop: 4 },
  noteLine: { fontSize: 13, color: colors.textMuted, fontStyle: "italic", marginTop: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 12, fontWeight: "700", color: colors.text },
  chipTextOn: { color: colors.white },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 8, minHeight: 40, color: colors.text, fontSize: 13 },
  del: { fontSize: 12, color: colors.danger, fontWeight: "700" },
  lost: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, marginTop: 8 },
  lostText: { fontSize: 14, fontWeight: "800", color: colors.text },
});
