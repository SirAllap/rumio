import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";

import { useDark } from "@/lib/darkFlag";
import { breedHints, newDog, type Dog } from "@/lib/dogs";
import { tx, useLang } from "@/lib/i18n";
import { heatSensitivity } from "@/lib/petCare";
import { choosePhoto, explainPermission, PhotoPermissionError } from "@/lib/photos";
import { getPrefs, updatePrefs } from "@/lib/prefs";
import { colors, radius, spacing } from "@/lib/theme";

/**
 * Settings → Tus perros: one card per dog with what matters on a trail. Every
 * change is saved at once; heat, water and alerts use it everywhere.
 */
export default function DogsScreen() {
  useLang();
  useDark();
  const router = useRouter();
  const [dogs, setDogs] = useState<Dog[]>(getPrefs().dogsInfo);
  const save = (next: Dog[]) => {
    setDogs(next);
    updatePrefs({ dogsInfo: next });
  };
  const change = (id: string, patch: Partial<Dog>) => save(dogs.map((d) => (d.id === id ? { ...d, ...patch } : d)));

  function remove(d: Dog) {
    Alert.alert(
      tx("Remove this dog?", "¿Quitar este perro?"),
      d.name || tx("No name", "Sin nombre"),
      [
        { text: tx("Cancel", "Cancelar"), style: "cancel" },
        { text: tx("Remove", "Quitar"), style: "destructive", onPress: () => save(dogs.filter((x) => x.id !== d.id)) },
      ],
    );
  }

  async function photo(d: Dog) {
    try {
      const picked = await choosePhoto();
      if (!picked) return;
      let uri = picked.uri;
      try {
        const dest = new File(Paths.document, `dog-${d.id}-${picked.name.replace(/[^\w.-]/g, "")}`);
        if (dest.exists) dest.delete();
        new File(picked.uri).copy(dest);
        uri = dest.uri;
      } catch {
        // Keep the picker's copy.
      }
      change(d.id, { photo: uri });
    } catch (e) {
      if (e instanceof PhotoPermissionError) explainPermission(e);
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.intro}>
        {tx(
          "Tell me about them and I'll adjust heat warnings, water, alerts on the trail and the plan to each one. Everything stays on your phone.",
          "Cuéntame cómo son y ajusto a cada uno los avisos de calor, el agua, las alertas en el camino y el plan. Todo se queda en tu móvil.",
        )}
      </Text>
      {dogs.map((d, i) => (
        <DogCard key={d.id} dog={d} n={i + 1} onChange={(p) => change(d.id, p)} onRemove={() => remove(d)} onPhoto={() => photo(d)} />
      ))}
      {dogs.length < 6 && (
        <Pressable
          style={styles.add}
          onPress={() => save([...dogs, newDog(dogs.length)])}
          accessibilityRole="button"
        >
          <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
          <Text style={styles.addText}>{dogs.length ? tx("Add another dog", "Añadir otro perro") : tx("Add a dog", "Añadir perro")}</Text>
        </Pressable>
      )}
      {dogs.length ? (
        <Pressable style={styles.link} onPress={() => router.push("/dog-diary")} accessibilityRole="button">
          <Text style={styles.linkText}>📔 {tx("Their diary: outings and stats", "Su diario: salidas y estadísticas")}</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.icon} />
        </Pressable>
      ) : null}
      <Pressable style={styles.link} onPress={() => router.push("/pet-first-aid")} accessibilityRole="button">
        <Text style={styles.linkText}>🩹 {tx("First aid and kit for dogs", "Primeros auxilios y botiquín para perros")}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.icon} />
      </Pressable>
      <Pressable style={styles.link} onPress={() => router.push("/lost-dog")} accessibilityRole="button">
        <Text style={styles.linkText}>🆘 {tx("Lost dog? What to do now", "¿Perro perdido? Qué hacer ya")}</Text>
        <Ionicons name="chevron-forward" size={18} color={colors.icon} />
      </Pressable>
    </ScrollView>
  );
}

function DogCard({
  dog: d,
  n,
  onChange,
  onRemove,
  onPhoto,
}: {
  dog: Dog;
  n: number;
  onChange: (p: Partial<Dog>) => void;
  onRemove: () => void;
  onPhoto: () => void;
}) {
  const [weight, setWeight] = useState(d.weightKg != null ? String(d.weightKg).replace(".", ",") : "");
  const [km, setKm] = useState(d.comfortKm != null ? String(d.comfortKm) : "");
  const [climb, setClimb] = useState(d.comfortClimbM != null ? String(d.comfortClimbM) : "");
  const num = (s: string) => {
    const v = Number(s.replace(",", "."));
    return s.trim() && Number.isFinite(v) && v > 0 ? v : undefined;
  };
  const sens = heatSensitivity(d);
  const title = d.name.trim() || tx(`Dog ${n}`, `Perro ${n}`);

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Pressable onPress={onPhoto} style={styles.photo} accessibilityRole="button" accessibilityLabel={tx("Photo", "Foto")}>
          {d.photo ? <Image source={{ uri: d.photo }} style={styles.photoImg} contentFit="cover" /> : <Text style={styles.photoEmoji}>🐕</Text>}
        </Pressable>
        <View style={{ flex: 1 }}>
          <TextInput
            style={[styles.input, styles.name]}
            value={d.name}
            placeholder={tx("Name", "Nombre")}
            placeholderTextColor={colors.textFaint}
            onChangeText={(v) => onChange({ name: v })}
            maxLength={30}
            accessibilityLabel={tx("Name", "Nombre")}
          />
        </View>
        <Pressable onPress={onRemove} hitSlop={10} accessibilityRole="button" accessibilityLabel={tx(`Remove ${title}`, `Quitar a ${title}`)}>
          <Ionicons name="trash-outline" size={20} color={colors.textMuted} />
        </Pressable>
      </View>

      <View style={styles.row2}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{tx("Weight (kg)", "Peso (kg)")}</Text>
          <TextInput
            style={styles.input}
            value={weight}
            keyboardType="decimal-pad"
            placeholder="20"
            placeholderTextColor={colors.textFaint}
            onChangeText={(v) => {
              setWeight(v);
              onChange({ weightKg: num(v) });
            }}
            accessibilityLabel={tx("Weight", "Peso")}
          />
        </View>
        <View style={{ flex: 2 }}>
          <Text style={styles.label}>{tx("Breed (optional)", "Raza (opcional)")}</Text>
          <TextInput
            style={styles.input}
            value={d.breed ?? ""}
            placeholder={tx("Mixed, podenco…", "Mestizo, podenco…")}
            placeholderTextColor={colors.textFaint}
            onChangeText={(v) => onChange({ breed: v || undefined })}
            onBlur={() => {
              const h = breedHints(d.breed ?? "");
              if (h.brachy && !d.brachy) onChange({ brachy: true });
              else if (h.double && d.coat === "short") onChange({ coat: "double" });
            }}
            accessibilityLabel={tx("Breed", "Raza")}
          />
        </View>
      </View>

      <Text style={styles.label}>{tx("Age", "Edad")}</Text>
      <Chips
        value={d.age}
        onChange={(age) => onChange({ age })}
        options={[
          ["puppy", tx("Puppy", "Cachorro")],
          ["adult", tx("Adult", "Adulto")],
          ["senior", tx("Senior", "Mayor")],
        ]}
      />
      <Text style={styles.label}>{tx("Coat", "Pelo")}</Text>
      <Chips
        value={d.coat}
        onChange={(coat) => onChange({ coat })}
        options={[
          ["short", tx("Short", "Corto")],
          ["long", tx("Long", "Largo")],
          ["double", tx("Double coat", "Doble capa")],
        ]}
      />

      <Toggle label={tx("Short muzzle", "Hocico chato")} hint={tx("Bulldog, pug, boxer… heat hits them much earlier", "Bulldog, carlino, bóxer… el calor les afecta mucho antes")} value={d.brachy} onChange={(brachy) => onChange({ brachy })} />
      <Toggle label={tx("Overweight", "Sobrepeso")} value={d.overweight} onChange={(overweight) => onChange({ overweight })} />
      <Toggle label={tx("Heart problems", "Problemas de corazón")} value={d.heart} onChange={(heart) => onChange({ heart })} />
      <Toggle label={tx("Breathing problems", "Problemas respiratorios")} value={d.breathing} onChange={(breathing) => onChange({ breathing })} />
      <Toggle label={tx("Joint problems", "Problemas de articulaciones")} value={d.joints} onChange={(joints) => onChange({ joints })} />
      <Toggle label={tx("Goes off-leash in the countryside", "Va suelto por el campo")} value={d.offLeash} onChange={(offLeash) => onChange({ offLeash })} />
      <Toggle
        label={tx("Reacts to livestock or other dogs", "Reacciona al ganado o a otros perros")}
        value={d.reactive}
        onChange={(reactive) => onChange({ reactive })}
      />
      <Toggle label={tx("Loves water", "Le encanta el agua")} value={d.likesWater} onChange={(likesWater) => onChange({ likesWater })} />

      <View style={styles.row2}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{tx("Comfortable km", "Km cómodos")}</Text>
          <TextInput
            style={styles.input}
            value={km}
            keyboardType="number-pad"
            placeholder="—"
            placeholderTextColor={colors.textFaint}
            onChangeText={(v) => {
              setKm(v);
              onChange({ comfortKm: num(v) });
            }}
            accessibilityLabel={tx("Comfortable km", "Km cómodos")}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{tx("Comfortable climb (m)", "Desnivel cómodo (m)")}</Text>
          <TextInput
            style={styles.input}
            value={climb}
            keyboardType="number-pad"
            placeholder="—"
            placeholderTextColor={colors.textFaint}
            onChangeText={(v) => {
              setClimb(v);
              onChange({ comfortClimbM: num(v) });
            }}
            accessibilityLabel={tx("Comfortable climb", "Desnivel cómodo")}
          />
        </View>
      </View>

      <Text style={styles.sens}>
        {sens.deg > 0
          ? tx(
              `🌡️ Heat: I'll warn ${sens.deg} °C earlier for ${title} (${sens.why.join(", ")}).`,
              `🌡️ Calor: aviso ${sens.deg} °C antes para ${title} (${sens.why.join(", ")}).`,
            )
          : tx(`🌡️ Heat: standard thresholds for ${title}.`, `🌡️ Calor: umbrales normales para ${title}.`)}
      </Text>
    </View>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.toggleLabel}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

function Chips<V extends string>({ value, onChange, options }: { value: V; onChange: (v: V) => void; options: readonly (readonly [V, string])[] }) {
  return (
    <View style={styles.chipRow}>
      {options.map(([v, label]) => (
        <Pressable
          key={v}
          onPress={() => onChange(v)}
          style={[styles.chip, value === v && styles.chipActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: value === v }}
        >
          <Text style={[styles.chipText, value === v && styles.chipTextActive]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, gap: 14, paddingBottom: 40 },
  intro: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 14, gap: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  photo: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primarySurface,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  photoImg: { width: "100%", height: "100%" },
  photoEmoji: { fontSize: 26 },
  name: { fontSize: 17, fontWeight: "800" },
  row2: { flexDirection: "row", gap: 10 },
  label: { fontSize: 12, color: colors.textMuted, marginTop: 10, marginBottom: 4 },
  input: {
    height: 42,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    color: colors.text,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.borderStrong },
  chipActive: { backgroundColor: colors.primarySurface, borderColor: colors.primary },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
  chipTextActive: { color: colors.primary, fontWeight: "800" },
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  toggleLabel: { fontSize: 14, fontWeight: "600", color: colors.text },
  hint: { fontSize: 11, color: colors.textFaint, marginTop: 1 },
  sens: { fontSize: 12, color: colors.textMuted, marginTop: 10 },
  add: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.primary,
    borderRadius: radius.lg,
    paddingVertical: 14,
  },
  addText: { color: colors.primary, fontWeight: "800", fontSize: 15 },
  link: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
  },
  linkText: { fontSize: 14, fontWeight: "700", color: colors.text },
});
