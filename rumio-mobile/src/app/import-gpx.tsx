import * as DocumentPicker from "expo-document-picker";
import { tx } from "@/lib/i18n";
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

type Picked = { uri: string; name: string; title: string };

/** Pull the first <name> out of a GPX so the title can be prefilled. */
function titleFromGpx(xml: string, fallback: string): string {
  const m = xml.match(/<name>\s*(?:<!\[CDATA\[)?([^<\]]+?)(?:\]\]>)?\s*<\/name>/i);
  return (m?.[1] || fallback).trim();
}

export default function ImportGpxScreen() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [picked, setPicked] = useState<Picked[]>([]);
  // Per-file failure reason (by uri) after an import attempt, for retrying.
  const [failed, setFailed] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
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
        multiple: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const gpx = res.assets.filter((a) => /\.gpx$/i.test(a.name));
      const skipped = res.assets.length - gpx.length;
      if (gpx.length === 0) {
        Alert.alert("Not a GPX file", "Please choose files ending in .gpx.");
        return;
      }
      const next: Picked[] = [];
      for (const asset of gpx) {
        const base = asset.name.replace(/\.gpx$/i, "");
        let title = base;
        try {
          title = titleFromGpx(await new File(asset.uri).text(), base);
        } catch {
          // Title prefill is best-effort; the filename is a fine fallback.
        }
        next.push({ uri: asset.uri, name: asset.name, title });
      }
      setFailed({});
      // Merge with what's already chosen, ignoring the same file picked twice.
      setPicked((prev) => {
        const seen = new Set(prev.map((p) => p.uri));
        return [...prev, ...next.filter((n) => !seen.has(n.uri))];
      });
      if (skipped > 0) {
        Alert.alert("Some files skipped", `${skipped} file(s) weren't .gpx and were ignored.`);
      }
    } catch (e) {
      Alert.alert("Error", errorMessage(e, "Could not open the file."));
    }
  }

  async function save() {
    if (picked.length === 0) {
      Alert.alert("Choose a file", "Pick at least one GPX file first.");
      return;
    }
    if (picked.some((p) => !p.title.trim())) {
      Alert.alert("Title required", "Every route needs a title.");
      return;
    }
    setSaving(true);
    setFailed({});
    const errors: Record<string, string> = {};
    const ok: number[] = [];
    const remaining: Picked[] = [];
    setProgress({ done: 0, total: picked.length });
    // Sequential on purpose: the free API tier is small and each upload parses
    // geometry + renders a thumbnail.
    for (let i = 0; i < picked.length; i++) {
      const item = picked[i];
      try {
        // Fresh FormData per attempt (token-refresh retry), appending the File as
        // a Blob like the recorder does (SDK 56 rejects {uri,name,type}).
        const makeForm = () => {
          const form = new FormData();
          form.append("gpx_file", new File(item.uri) as unknown as Blob, item.name);
          form.append("title", item.title.trim());
          form.append("activity_type", activity);
          form.append("is_public", isPublic ? "true" : "false");
          tags.forEach((t) => form.append("tags", t));
          return form;
        };
        const route = await createRoute(makeForm);
        ok.push(route.id);
      } catch (e) {
        errors[item.uri] = errorMessage(e, "The server rejected the GPX file.");
        remaining.push(item);
      }
      setProgress({ done: i + 1, total: picked.length });
    }
    setProgress(null);
    setSaving(false);

    if (remaining.length === 0) {
      if (ok.length === 1) router.replace(`/route/${ok[0]}`);
      else {
        Alert.alert("Imported", `${ok.length} routes imported.`);
        router.replace("/profile");
      }
      return;
    }
    // Keep only the failures so the user can fix/retry them.
    setPicked(remaining);
    setFailed(errors);
    Alert.alert(
      "Import finished with errors",
      `${ok.length} of ${ok.length + remaining.length} imported. The rest are listed below.`,
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.hint}>
        {tx("Import one or more .gpx files from your phone (e.g. downloaded from AllTrails or Komoot).", "Importa uno o varios archivos .gpx del móvil (por ejemplo, descargados de Wikiloc, AllTrails o Komoot).")}
        Distance, elevation and difficulty are calculated for you.
      </Text>
      <Pressable style={styles.pick} onPress={pick} disabled={saving}>
        <Text style={styles.pickText}>
          {picked.length === 0
            ? "Choose GPX file(s)"
            : `${picked.length} file${picked.length === 1 ? "" : "s"} · tap to add more`}
        </Text>
      </Pressable>
      {picked.map((p) => (
        <View key={p.uri} style={styles.fileRow}>
          <TextInput
            style={styles.input}
            placeholder="Route title"
            value={p.title}
            editable={!saving}
            onChangeText={(t) =>
              setPicked((prev) => prev.map((x) => (x.uri === p.uri ? { ...x, title: t } : x)))
            }
          />
          <Text style={styles.fileName} numberOfLines={1}>
            {p.name}
          </Text>
          {failed[p.uri] ? <Text style={styles.fileError}>{failed[p.uri]}</Text> : null}
        </View>
      ))}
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
        {saving && !progress ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.saveText}>
            {progress
              ? `Importing ${progress.done}/${progress.total}…`
              : picked.length > 1
                ? `Import ${picked.length} routes`
                : "Import route"}
          </Text>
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
  fileRow: { gap: 4 },
  fileName: { fontSize: 11, color: "#9ca3af", paddingHorizontal: 4 },
  fileError: { fontSize: 12, color: "#b91c1c", paddingHorizontal: 4 },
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
