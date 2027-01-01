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
import { formatDistance, formatElevation } from "@/lib/format";
import { summarizeGpx, type GpxSummary } from "@/lib/gpxSummary";
import { ACTIVITY_LABELS } from "@/lib/types";

type Picked = { uri: string; name: string; title: string; summary: GpxSummary | null };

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
        Alert.alert(tx("Not a GPX file", "No es un GPX"), tx("Please choose files ending in .gpx.", "Elige archivos que terminen en .gpx."));
        return;
      }
      const next: Picked[] = [];
      for (const asset of gpx) {
        const base = asset.name.replace(/\.gpx$/i, "");
        let title = base;
        let summary: GpxSummary | null = null;
        try {
          const xml = await new File(asset.uri).text();
          title = titleFromGpx(xml, base);
          summary = summarizeGpx(xml);
        } catch {
          // Preview is best-effort; the server still validates the file.
        }
        next.push({ uri: asset.uri, name: asset.name, title, summary });
      }
      setFailed({});
      // Merge with what's already chosen, ignoring the same file picked twice.
      setPicked((prev) => {
        const seen = new Set(prev.map((p) => p.uri));
        return [...prev, ...next.filter((n) => !seen.has(n.uri))];
      });
      if (skipped > 0) {
        Alert.alert(tx("Some files skipped", "Archivos ignorados"), tx(`${skipped} file(s) weren't .gpx and were ignored.`, `${skipped === 1 ? "1 archivo no era" : `${skipped} archivos no eran`} .gpx y se han ignorado.`));
      }
    } catch (e) {
      Alert.alert("Error", errorMessage(e, tx("Could not open the file.", "No se pudo abrir el archivo.")));
    }
  }

  async function save() {
    if (picked.length === 0) {
      Alert.alert(tx("Choose a file", "Elige un archivo"), tx("Pick at least one GPX file first.", "Primero elige al menos un GPX."));
      return;
    }
    if (picked.some((p) => !p.title.trim())) {
      Alert.alert(tx("Title required", "Falta el título"), tx("Every route needs a title.", "Cada ruta necesita un título."));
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
        errors[item.uri] = errorMessage(e, tx("The server rejected the GPX file.", "El servidor rechazó el GPX."));
        remaining.push(item);
      }
      setProgress({ done: i + 1, total: picked.length });
    }
    setProgress(null);
    setSaving(false);

    if (remaining.length === 0) {
      if (ok.length === 1) router.replace(`/route/${ok[0]}`);
      else {
        Alert.alert(tx("Imported", "Importadas"), tx(`${ok.length} routes imported.`, `${ok.length} rutas importadas.`));
        router.replace("/profile");
      }
      return;
    }
    // Keep only the failures so the user can fix/retry them.
    setPicked(remaining);
    setFailed(errors);
    Alert.alert(
      tx("Import finished with errors", "Importación con errores"),
      tx(
        `${ok.length} of ${ok.length + remaining.length} imported. The rest are listed below.`,
        `${ok.length} de ${ok.length + remaining.length} importadas. Las demás están abajo.`,
      ),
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
        {tx(" Distance, elevation and difficulty are calculated for you.", " La distancia, el desnivel y la dificultad se calculan solos.")}
      </Text>
      <Pressable accessibilityRole="button" style={styles.pick} onPress={pick} disabled={saving}>
        <Text style={styles.pickText}>
          {picked.length === 0
            ? tx("Choose GPX files", "Elegir archivos GPX")
            : tx(
                `${picked.length} file${picked.length === 1 ? "" : "s"} · tap to add more`,
                `${picked.length} archivo${picked.length === 1 ? "" : "s"} · toca para añadir más`,
              )}
        </Text>
      </Pressable>
      {picked.map((p) => (
        <View key={p.uri} style={styles.fileRow}>
          <TextInput
            style={styles.input}
            placeholder={tx("Route title", "Título de la ruta")}
            value={p.title}
            editable={!saving}
            onChangeText={(t) =>
              setPicked((prev) => prev.map((x) => (x.uri === p.uri ? { ...x, title: t } : x)))
            }
          />
          <Text style={styles.fileName} numberOfLines={1}>
            {p.name}
          </Text>
          {p.summary && <SummaryCard s={p.summary} />}
          <Pressable
            onPress={() => setPicked((prev) => prev.filter((x) => x.uri !== p.uri))}
            disabled={saving}
            accessibilityRole="button"
          >
            <Text style={styles.remove}>{tx("Remove", "Quitar")}</Text>
          </Pressable>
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
            accessibilityLabel={`${tx("Activity", "Actividad")}: ${label}`}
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
      <Pressable accessibilityRole="button" style={[styles.save, !picked.length && { opacity: 0.45 }]} onPress={save} disabled={saving || !picked.length}>
        {saving && !progress ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.saveText}>
            {progress
              ? tx(`Importing ${progress.done}/${progress.total}…`, `Importando ${progress.done}/${progress.total}…`)
              : picked.length > 1
                ? tx(`Import ${picked.length} routes`, `Importar ${picked.length} rutas`)
                : tx("Import route", "Importar ruta")}
          </Text>
        )}
      </Pressable>
    </ScrollView>
  );
}

const KIND_LABEL: Record<string, [string, string]> = {
  loop: ["Loop", "Circular"],
  out_and_back: ["Out and back", "Ida y vuelta"],
  point_to_point: ["One way", "Lineal"],
};

/** What the chosen file holds, so a bad or empty GPX is spotted before upload. */
function SummaryCard({ s }: { s: GpxSummary }) {
  if (s.points < 2) {
    return (
      <Text style={styles.fileError}>
        {tx("No track points found in this file.", "Este archivo no tiene puntos de recorrido.")}
      </Text>
    );
  }
  const kind = KIND_LABEL[s.kind];
  return (
    <View style={styles.card}>
      <View style={styles.cardRow}>
        <Stat label={tx("Distance", "Distancia")} value={formatDistance(s.distanceKm)} />
        <Stat
          label={tx("Climb", "Desnivel")}
          value={s.hasElevation ? `+${formatElevation(s.gainM)}` : "—"}
        />
        <Stat label={tx("Type", "Tipo")} value={kind ? tx(kind[0], kind[1]) : "—"} />
      </View>
      {s.profile.length > 1 && (
        <View style={styles.profile}>
          {s.profile.map((h, i) => (
            <View key={i} style={[styles.profileBar, { height: `${Math.round(12 + h * 88)}%` }]} />
          ))}
        </View>
      )}
      <Text style={styles.cardNote}>
        {[
          s.hasElevation
            ? tx("With altitude", "Con alturas")
            : tx("No altitude — Rumio will look it up", "Sin alturas: Rumio las buscará"),
          s.waypoints > 0
            ? tx(`${s.waypoints} point(s) of interest`, `${s.waypoints} ${s.waypoints === 1 ? "punto" : "puntos"} de interés`)
            : "",
          s.hasTime ? tx("With times", "Con horas") : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 12,
    padding: 12,
    gap: 8,
    backgroundColor: "#f6f1e9",
  },
  cardRow: { flexDirection: "row", gap: 8 },
  statLabel: { fontSize: 13, color: "#746a5e" },
  statValue: { fontSize: 16, fontWeight: "800", color: "#22201d" },
  profile: { height: 36, flexDirection: "row", alignItems: "flex-end", gap: 1 },
  profileBar: { flex: 1, backgroundColor: "#bf4e2a", borderTopLeftRadius: 2, borderTopRightRadius: 2, opacity: 0.8 },
  cardNote: { fontSize: 12, color: "#5f574d" },
  remove: { fontSize: 12, color: "#b91c1c", fontWeight: "700", paddingHorizontal: 4 },
  container: { flex: 1, backgroundColor: "#fff" },
  content: { padding: 16, gap: 12 },
  hint: { fontSize: 13, color: "#746a5e" },
  pick: {
    borderWidth: 1,
    borderColor: "#bf4e2a",
    borderStyle: "dashed",
    borderRadius: 10,
    paddingVertical: 16,
    alignItems: "center",
    backgroundColor: "#fbf1ea",
  },
  pickText: { color: "#bf4e2a", fontWeight: "700" },
  input: {
    color: "#22201d",
    height: 44,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  fileRow: { gap: 4 },
  fileName: { fontSize: 12, color: "#a39787", paddingHorizontal: 4 },
  fileError: { fontSize: 12, color: "#b91c1c", paddingHorizontal: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
  save: {
    backgroundColor: "#bf4e2a",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
  },
  saveText: { color: "#fff", fontWeight: "700", fontSize: 16 },
});
