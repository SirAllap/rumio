import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  deleteRoute,
  errorMessage,
  getRoute,
  updateRoute,
} from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ACTIVITY_LABELS, ROUTE_TAGS } from "@/lib/types";
import { tx } from "@/lib/i18n";

export default function EditRouteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [activity, setActivity] = useState("hiking");
  const [tags, setTags] = useState<string[]>([]);
  const [isPublic, setIsPublic] = useState(true);

  useEffect(() => {
    getRoute(id)
      .then((r) => {
        // Only the owner may edit.
        if (!user || user.username !== r.user) {
          setAllowed(false);
          return;
        }
        setAllowed(true);
        setTitle(r.title);
        setDescription(r.description ?? "");
        setActivity(r.activity_type);
        setTags(r.tags ?? []);
        setIsPublic(r.is_public);
      })
      .catch(() => setAllowed(false))
      .finally(() => setLoading(false));
  }, [id, user]);

  function toggleTag(slug: string) {
    setTags((prev) =>
      prev.includes(slug) ? prev.filter((t) => t !== slug) : [...prev, slug],
    );
  }

  async function save() {
    if (!title.trim()) {
      Alert.alert(tx("Title required", "Falta el título"), tx("Give your route a title.", "Ponle un título a tu ruta."));
      return;
    }
    setSaving(true);
    try {
      await updateRoute(Number(id), {
        title: title.trim(),
        description: description.trim(),
        activity_type: activity,
        tags,
        is_public: isPublic,
      });
      router.back();
    } catch (e) {
      Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not save your changes.", "No se pudieron guardar los cambios.")));
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete() {
    Alert.alert(
      tx("Delete route?", "¿Borrar la ruta?"),
      tx("This permanently removes the route and all its comments, reviews and photos.", "Se borrará para siempre la ruta con sus comentarios, valoraciones y fotos."),
      [
        { text: tx("Cancel", "Cancelar"), style: "cancel" },
        {
          text: tx("Delete", "Borrar"),
          style: "destructive",
          onPress: async () => {
            if (deleting) return;
            setDeleting(true);
            try {
              await deleteRoute(Number(id));
              // Leave the (now-deleted) detail screen behind us.
              router.dismissAll?.();
              router.replace("/(tabs)");
            } catch (e) {
              Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not delete the route.", "No se pudo borrar la ruta.")));
              setDeleting(false);
            }
          },
        },
      ],
    );
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#bf4e2a" />;

  if (!allowed) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: tx("Edit route", "Editar ruta") }} />
        <Text style={styles.muted}>{tx("You can only edit your own routes.", "Solo puedes editar tus propias rutas.")}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: tx("Edit route", "Editar ruta") }} />

      <Text style={styles.label}>{tx("Title", "Título")}</Text>
      <TextInput style={styles.input} value={title} onChangeText={setTitle} />

      <Text style={styles.label}>{tx("Description", "Descripción")}</Text>
      <TextInput
        style={[styles.input, styles.multiline]}
        value={description}
        onChangeText={setDescription}
        placeholder={tx("What makes this route worth doing?", "¿Qué tiene de especial esta ruta?")}
        multiline
      />

      <Text style={styles.label}>{tx("Activity", "Actividad")}</Text>
      <View style={styles.chipWrap}>
        {Object.entries(ACTIVITY_LABELS).map(([key, label]) => (
          <Pressable
            key={key}
            onPress={() => setActivity(key)}
            style={[styles.chip, activity === key && styles.chipActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: activity === key }}
          >
            <Text style={[styles.chipText, activity === key && styles.chipTextActive]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>{tx("Tags", "Etiquetas")}</Text>
      <View style={styles.chipWrap}>
        {Object.entries(ROUTE_TAGS).map(([slug, label]) => {
          const on = tags.includes(slug);
          return (
            <Pressable
              key={slug}
              onPress={() => toggleTag(slug)}
              style={[styles.chip, on && styles.chipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.chipText, on && styles.chipTextActive]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.publicRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>{tx("Public", "Pública")}</Text>
          <Text style={styles.hint}>
            {isPublic
              ? tx("Anyone can discover this route.", "Cualquiera puede encontrar esta ruta.")
              : tx("Only you can see this route.", "Solo tú puedes ver esta ruta.")}
          </Text>
        </View>
        <Switch
          value={isPublic}
          onValueChange={setIsPublic}
          accessibilityLabel={tx("Public route", "Ruta pública")}
          trackColor={{ true: "#bf4e2a", false: "#d9cfc2" }} thumbColor="#ffffff"
        />
      </View>

      <Pressable accessibilityRole="button"
        style={[styles.saveBtn, saving && styles.off]}
        onPress={save}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.saveText}>{tx("Save changes", "Guardar cambios")}</Text>
        )}
      </Pressable>

      <Pressable accessibilityRole="button"
        style={[styles.deleteBtn, deleting && styles.off]}
        onPress={confirmDelete}
        disabled={deleting || saving}
      >
        <Text style={styles.deleteText}>
          {deleting ? tx("Deleting…", "Borrando…") : tx("Delete route", "Borrar ruta")}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  content: { padding: 16, paddingBottom: 40, gap: 6 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  muted: { color: "#746a5e" },
  label: { fontSize: 14, fontWeight: "700", color: "#22201d", marginTop: 14 },
  hint: { fontSize: 12, color: "#746a5e", marginTop: 2 },
  input: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    minHeight: 44,
    color: "#22201d",
  },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d6caba",
  },
  chipActive: { backgroundColor: "#22201d", borderColor: "#22201d" },
  chipText: { color: "#5f574d", fontSize: 13 },
  chipTextActive: { color: "#f6f1e9", fontWeight: "800" },
  publicRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16 },
  saveBtn: {
    marginTop: 24,
    backgroundColor: "#bf4e2a",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  off: { opacity: 0.6 },
  saveText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  deleteBtn: { marginTop: 14, paddingVertical: 12, alignItems: "center" },
  deleteText: { color: "#dc2626", fontWeight: "700" },
});
