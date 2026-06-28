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

export default function EditRouteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [saving, setSaving] = useState(false);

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
      Alert.alert("Title required", "Give your route a title.");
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
      Alert.alert("Error", errorMessage(e, "Could not save your changes."));
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete() {
    Alert.alert(
      "Delete route?",
      "This permanently removes the route and all its comments, reviews and photos.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteRoute(Number(id));
              // Leave the (now-deleted) detail screen behind us.
              router.dismissAll?.();
              router.replace("/(tabs)");
            } catch (e) {
              Alert.alert("Error", errorMessage(e, "Could not delete the route."));
            }
          },
        },
      ],
    );
  }

  if (loading) return <ActivityIndicator style={{ flex: 1 }} color="#15803d" />;

  if (!allowed) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: "Edit route" }} />
        <Text style={styles.muted}>You can only edit your own routes.</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: "Edit route" }} />

      <Text style={styles.label}>Title</Text>
      <TextInput style={styles.input} value={title} onChangeText={setTitle} />

      <Text style={styles.label}>Description</Text>
      <TextInput
        style={[styles.input, styles.multiline]}
        value={description}
        onChangeText={setDescription}
        placeholder="What makes this route worth doing?"
        multiline
      />

      <Text style={styles.label}>Activity</Text>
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

      <Text style={styles.label}>Tags</Text>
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
          <Text style={styles.label}>Public</Text>
          <Text style={styles.hint}>
            {isPublic
              ? "Anyone can discover this route."
              : "Only you can see this route."}
          </Text>
        </View>
        <Switch
          value={isPublic}
          onValueChange={setIsPublic}
          trackColor={{ true: "#15803d" }}
        />
      </View>

      <Pressable
        style={[styles.saveBtn, saving && styles.off]}
        onPress={save}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.saveText}>Save changes</Text>
        )}
      </Pressable>

      <Pressable style={styles.deleteBtn} onPress={confirmDelete}>
        <Text style={styles.deleteText}>Delete route</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  content: { padding: 16, paddingBottom: 40, gap: 6 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  muted: { color: "#6b7280" },
  label: { fontSize: 14, fontWeight: "700", color: "#111827", marginTop: 14 },
  hint: { fontSize: 12, color: "#6b7280", marginTop: 2 },
  input: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    minHeight: 44,
  },
  multiline: { minHeight: 96, textAlignVertical: "top" },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d1d5db",
  },
  chipActive: { backgroundColor: "#dcfce7", borderColor: "#15803d" },
  chipText: { color: "#4b5563", fontSize: 13 },
  chipTextActive: { color: "#15803d", fontWeight: "700" },
  publicRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16 },
  saveBtn: {
    marginTop: 24,
    backgroundColor: "#15803d",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  off: { opacity: 0.6 },
  saveText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  deleteBtn: { marginTop: 14, paddingVertical: 12, alignItems: "center" },
  deleteText: { color: "#dc2626", fontWeight: "700" },
});
