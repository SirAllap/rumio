import * as Location from "expo-location";
import { useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";

import { VetNearby } from "@/components/VetNearby";
import { useDark } from "@/lib/darkFlag";
import { tx, useLang } from "@/lib/i18n";
import { clearLost, LOST_STEPS, loadLost, lostNotice, mapsLink, saveLost, stamp, type LostState, type StepAction } from "@/lib/lostDog";
import { getPrefs } from "@/lib/prefs";
import { colors, radius, spacing } from "@/lib/theme";

function hm(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/**
 * "Perro perdido": save where you last saw them, the steps for the first hours
 * (062/SEPRONA, police, chip registry, shelters…) and a notice to share. Kept on
 * the phone so closing the app doesn't lose anything.
 */
export default function LostDogScreen() {
  useLang();
  useDark();
  const params = useLocalSearchParams<{ route?: string; lat?: string; lng?: string }>();
  const dogs = getPrefs().dogsInfo;
  const [s, setS] = useState<LostState>(() => {
    const saved = loadLost() ?? { done: [] };
    const lat = Number(params.lat);
    const lng = Number(params.lng);
    return {
      ...saved,
      dogId: saved.dogId ?? (dogs.length === 1 ? dogs[0].id : undefined),
      route: saved.route ?? (params.route || undefined),
      car: saved.car ?? (params.lat && Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined),
    };
  });
  const [locating, setLocating] = useState<"seen" | "car" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dog = dogs.find((d) => d.id === s.dogId);

  function update(patch: Partial<LostState>) {
    setS((prev) => {
      const next = { ...prev, ...patch, startedAt: prev.startedAt ?? stamp() };
      saveLost(next);
      return next;
    });
  }

  async function here(what: "seen" | "car") {
    setLocating(what);
    setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") throw new Error("perm");
      const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const spot = { lat: p.coords.latitude, lng: p.coords.longitude };
      if (what === "seen") update({ lastSeen: { ...spot, at: stamp() }, done: s.done.includes("stay") ? s.done : [...s.done, "stay"] });
      else update({ car: spot });
    } catch {
      setError(tx("Couldn't get your location. Check that location is on.", "No se pudo obtener tu ubicación. Revisa que esté activada."));
    } finally {
      setLocating(null);
    }
  }

  function toggle(id: string) {
    update({ done: s.done.includes(id) ? s.done.filter((x) => x !== id) : [...s.done, id] });
  }

  async function shareNotice() {
    await Share.share({ message: lostNotice(s, dog) }).catch(() => undefined);
  }
  async function sharePhoto() {
    if (!dog?.photo) return;
    try {
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(dog.photo, { mimeType: "image/jpeg", dialogTitle: dog.name || undefined });
    } catch {
      setError(tx("Couldn't share the photo.", "No se pudo compartir la foto."));
    }
  }

  function found() {
    clearLost();
    setS({ done: [], phone: s.phone, dogId: s.dogId });
  }

  const vetSpot = s.lastSeen ?? s.car;
  const action = (a: StepAction, i: number) => {
    if (a.kind === "tel" || a.kind === "url")
      return (
        <Pressable key={i} style={styles.act} onPress={() => Linking.openURL(a.kind === "tel" ? `tel:${a.number}` : a.url)} accessibilityRole="button">
          <Text style={styles.actText}>{a.kind === "tel" ? `📞 ${a.label}` : `🔗 ${a.label}`}</Text>
        </Pressable>
      );
    if (a.kind === "car")
      return s.car ? (
        <Pressable key={i} style={styles.act} onPress={() => Linking.openURL(mapsLink(s.car!.lat, s.car!.lng))} accessibilityRole="button">
          <Text style={styles.actText}>🗺️ {tx("Car / start on the map", "Coche / inicio en el mapa")}</Text>
        </Pressable>
      ) : (
        <Pressable key={i} style={styles.act} onPress={() => here("car")} disabled={locating != null} accessibilityRole="button">
          <Text style={styles.actText}>📍 {tx("I'm at the car: save it", "Estoy en el coche: guardarlo")}</Text>
        </Pressable>
      );
    if (a.kind === "vets")
      return vetSpot ? (
        <View key={i} style={{ marginTop: 4 }}>
          <VetNearby lat={vetSpot.lat} lng={vetSpot.lng} auto={false} compact />
        </View>
      ) : null;
    return (
      <Pressable key={i} style={styles.act} onPress={shareNotice} accessibilityRole="button">
        <Text style={styles.actText}>📤 {tx("Share the notice", "Compartir el aviso")}</Text>
      </Pressable>
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.calm}>
        <Text style={styles.calmTitle}>{tx("Breathe. Most dogs lost on a walk turn up.", "Respira. La mayoría de perros perdidos en una ruta aparecen.")}</Text>
        <Text style={styles.calmText}>
          {tx("Go step by step. Everything here stays on your phone.", "Ve paso a paso. Todo lo de aquí se queda en tu móvil.")}
        </Text>
      </View>

      {dogs.length > 1 ? (
        <View style={styles.card}>
          <Text style={styles.label}>{tx("Who's lost?", "¿Quién se ha perdido?")}</Text>
          <View style={styles.chips}>
            {dogs.map((d, i) => (
              <Pressable key={d.id} onPress={() => update({ dogId: d.id })} style={[styles.chip, s.dogId === d.id && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: s.dogId === d.id }}>
                <Text style={[styles.chipText, s.dogId === d.id && styles.chipTextOn]}>{d.name || tx(`Dog ${i + 1}`, `Perro ${i + 1}`)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.label}>{tx("Last seen", "Visto por última vez")}</Text>
        {s.lastSeen ? (
          <Pressable onPress={() => Linking.openURL(mapsLink(s.lastSeen!.lat, s.lastSeen!.lng))} accessibilityRole="link">
            <Text style={styles.spot}>
              📍 {tx(`Saved at ${hm(s.lastSeen.at)}`, `Guardado a las ${hm(s.lastSeen.at)}`)} · {tx("see on the map", "ver en el mapa")}
            </Text>
          </Pressable>
        ) : null}
        <Pressable style={[styles.big, locating === "seen" && styles.off]} onPress={() => here("seen")} disabled={locating != null} accessibilityRole="button">
          {locating === "seen" ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.bigText}>{s.lastSeen ? tx("Update: I saw them here", "Actualizar: lo he visto aquí") : tx("Save: I last saw them here", "Guardar: lo vi por última vez aquí")}</Text>
          )}
        </Pressable>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>

      <Text style={styles.section}>{tx("What to do now", "Qué hacer ahora")}</Text>
      {LOST_STEPS.map((st) => {
        const done = s.done.includes(st.id);
        return (
          <View key={st.id} style={[styles.card, done && styles.cardDone]}>
            <Pressable style={styles.stepHead} onPress={() => toggle(st.id)} accessibilityRole="checkbox" accessibilityState={{ checked: done }}>
              <Text style={styles.check}>{done ? "☑" : "☐"}</Text>
              <Text style={[styles.stepTitle, done && styles.doneText]}>
                {st.icon} {st.title()}
              </Text>
            </Pressable>
            <Text style={styles.stepText}>{st.text()}</Text>
            {st.actions?.length ? <View style={styles.acts}>{st.actions.map(action)}</View> : null}
          </View>
        );
      })}

      <Text style={styles.section}>{tx("The notice", "El aviso")}</Text>
      <View style={styles.card}>
        <TextInput
          style={styles.input}
          placeholder={tx("Your phone for the notice", "Tu teléfono para el aviso")}
          placeholderTextColor={colors.textFaint}
          keyboardType="phone-pad"
          value={s.phone ?? ""}
          onChangeText={(v) => update({ phone: v.slice(0, 30) })}
        />
        <TextInput
          style={[styles.input, { minHeight: 60 }]}
          placeholder={tx("Colour, collar, marks, chip number…", "Color, collar, señas, número de chip…")}
          placeholderTextColor={colors.textFaint}
          multiline
          value={s.marks ?? ""}
          onChangeText={(v) => update({ marks: v.slice(0, 300) })}
        />
        <Text style={styles.preview}>{lostNotice(s, dog)}</Text>
        <View style={styles.acts}>
          <Pressable style={styles.big} onPress={shareNotice} accessibilityRole="button">
            <Text style={styles.bigText}>📤 {tx("Share the notice", "Compartir el aviso")}</Text>
          </Pressable>
          {dog?.photo ? (
            <Pressable style={styles.act} onPress={sharePhoto} accessibilityRole="button">
              <Text style={styles.actText}>🖼️ {tx(`Share ${dog.name || "their"} photo`, `Compartir la foto${dog.name ? ` de ${dog.name}` : ""}`)}</Text>
            </Pressable>
          ) : (
            <Text style={styles.hint}>{tx("Tip: add their photo in Settings → Your dogs.", "Consejo: pon su foto en Ajustes → Tus perros.")}</Text>
          )}
        </View>
      </View>

      {s.startedAt ? (
        <Pressable style={styles.found} onPress={found} accessibilityRole="button">
          <Text style={styles.foundText}>🎉 {tx("Found! Clear everything", "¡Encontrado! Borrar todo")}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, gap: spacing.md, paddingBottom: 48 },
  calm: { backgroundColor: colors.primarySurface, borderRadius: radius.lg, padding: spacing.lg, gap: 4 },
  calmTitle: { fontSize: 15, fontWeight: "800", color: colors.primary },
  calmText: { fontSize: 13, color: colors.text },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, gap: 8 },
  cardDone: { opacity: 0.7 },
  label: { fontSize: 13, fontWeight: "800", color: colors.text },
  section: { fontSize: 12, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.6, marginTop: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, color: colors.text, fontWeight: "600" },
  chipTextOn: { color: colors.white },
  spot: { fontSize: 13, color: colors.primary, fontWeight: "700" },
  big: { backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 14, alignItems: "center" },
  bigText: { color: colors.white, fontWeight: "800", fontSize: 14 },
  off: { opacity: 0.6 },
  error: { fontSize: 12, color: colors.danger },
  stepHead: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  check: { fontSize: 18, color: colors.primary, lineHeight: 20 },
  stepTitle: { flex: 1, fontSize: 14, fontWeight: "800", color: colors.text, lineHeight: 20 },
  doneText: { textDecorationLine: "line-through", color: colors.textMuted },
  stepText: { fontSize: 13, color: colors.text, lineHeight: 18 },
  acts: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  act: { borderWidth: 1, borderColor: colors.primaryBorder, backgroundColor: colors.primarySurface, borderRadius: radius.md, paddingHorizontal: 12, paddingVertical: 8 },
  actText: { fontSize: 13, fontWeight: "800", color: colors.primary },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, color: colors.text, fontSize: 14 },
  preview: { fontSize: 12, color: colors.textMuted, backgroundColor: colors.bg, borderRadius: radius.md, padding: 10, lineHeight: 17 },
  hint: { fontSize: 12, color: colors.textMuted },
  found: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, alignItems: "center", marginTop: 8 },
  foundText: { fontSize: 14, fontWeight: "800", color: colors.text },
});
