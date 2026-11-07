import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { TagPrivacyFields } from "@/components/TagPrivacyFields";
import { createRoute, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ACTIVITY_LABELS } from "@/lib/types";

type Picked = { uri: string; name: string };

/** Pull the first <name> out of a GPX so the title can be prefilled. */
function titleFromGpx(xml: string, fallback: string): string {
  const m = xml.match(/<name>\s*(?:<!\[CDATA\[)?([^<\]]+?)(?:\]\]>)?\s*<\/name>/i);
  return (m?.[1] || fallback).trim();
}

export default function ImportGpxScreen() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [title, setTitle] = useState("");
  const [activity, setActivity] = useState("hiking");
  const [tags, setTags] = useState<string[]>([]);
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) return null;

  async function pick() {
    try {
      // GPX has no reliable MIME type across Android file providers, so accept
      // everything and validate the extension/content ourselves.
      const res = await DocumentPicker.getDocumentAsync({
        type: "*/*",
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      if (!/\.gpx$/i.test(asset.name)) {
        Alert.alert("Not a GPX file", "Please choose a file ending in .gpx.");
        return;
      }
      const base = asset.name.replace(/\.gpx$/i, "");
      let suggested = base;
      try {
        suggested = titleFromGpx(await new File(asset.uri).text(), base);
      } catch {
        // Title prefill is best-effort; the user can type one.
      }
      setPicked({ uri: asset.uri, name: asset.name });
      setTitle((t) => t || suggested);
    } catch (e) {
      Alert.alert("Error", errorMessage(e, "Could not open the file."));
    }
  }

  async function save() {
    if (!picked) {
      Alert.alert("Choose a file", "Pick a GPX file first.");
      return;
    }
    if (!title.trim()) {
      Alert.alert("Title required", "Give your route a title.");
      return;
    }
    setSaving(true);
    try {
      // Fresh FormData per attempt (token-refresh retry), appending the File as
      // a Blob like the recorder does (SDK 56 rejects {uri,name,type}).
      const makeForm = () => {
        const form = new FormData();
        form.append("gpx_file", new File(picked.uri) as unknown as Blob, picked.name);
        form.append("title", title.trim());
        form.append("activity_type", activity);
        form.append("is_public", isPublic ? "true" : "false");
        tags.forEach((t) => form.append("tags", t));
        return form;
      };
      const route = await createRoute(makeForm);
      router.replace(`/route/${route.id}`);
    } catch (e) {
      Alert.alert("Import failed", errorMessage(e, "The server rejected the GPX file."));
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.hint}>
        Import a .gpx file from your phone (e.g. downloaded from AllTrails or Komoot).
        Distance, elevation and difficulty are calculated for you.
      </Text>
      <Pressable style={styles.pick} onPress={pick} disabled={saving}>
        <Text style={styles.pickText}>{picked ? picked.name : "Choose GPX file"}</Text>
      </Pressable>
      <TextInput
        style={styles.input}
        placeholder="Route title"
        value={title}
        onChangeText={setTitle}
      />
      <View style={styles.chips}>
        {Object.entries(ACTIVITY_LABELS).map(([k, label]) => (
          <Pressable
            key={k}
            onPress={() => setActivity(k)}
            style={[styles.chip, activity === k && styles.chipActive]}
            accessibilityRole="button"
            accessibilityState={{ selected: activity === k }}
            accessibilityLabel={`Activity: ${label}`}
          >
            <Text style={[styles.chipText, activity === k && styles.chipTextActive]}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
      <TagPrivacyFields
        tags={tags}
        onToggleTag={(slug) =>
          setTags((prev) =>
            prev.includes(slug) ? prev.filter((t) => t !== slug) : [...prev, slug],
          )
        }
        isPublic={isPublic}
        onChangePublic={setIsPublic}
      />
      <Pressable style={styles.save} onPress={save} disabled={saving}>
        {saving ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.saveText}>Import route</Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  content: { padding: 16, gap: 12 },
  hint: { fontSize: 13, color: "#6b7280" },
  pick: {
    borderWidth: 1,
    borderColor: "#15803d",
    borderStyle: "dashed",
    borderRadius: 10,
    paddingVertical: 16,
    alignItems: "center",
    backgroundColor: "#f0fdf4",
  },
  pickText: { color: "#15803d", fontWeight: "700" },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
  save: {
    backgroundColor: "#15803d",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  saveText: { color: "#fff", fontWeight: "700", fontSize: 16 },
});
