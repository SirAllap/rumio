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
import MapView, { Marker, Polyline, type MapPressEvent } from "react-native-maps";

import { mapThemeProps } from "@/lib/mapStyle";
import { createRouteFromPath, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { MAPS_ENABLED } from "@/lib/maps";
import { ACTIVITY_LABELS } from "@/lib/types";
import { MapUnavailable } from "@/components/MapUnavailable";
import { TagPrivacyFields } from "@/components/TagPrivacyFields";
import { tx } from "@/lib/i18n";

type Coord = { latitude: number; longitude: number };

export default function PlannerScreen() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [points, setPoints] = useState<Coord[]>([]);
  const [title, setTitle] = useState("");
  const [activity, setActivity] = useState("hiking");
  const [tags, setTags] = useState<string[]>([]);
  const [isPublic, setIsPublic] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  if (loading || !user) return null;

  function addPoint(e: MapPressEvent) {
    setPoints((p) => [...p, e.nativeEvent.coordinate]);
  }

  async function save() {
    if (points.length < 2) {
      Alert.alert(tx("Add points", "Añade puntos"), tx("Tap the map to add at least two points.", "Toca el mapa para añadir al menos dos puntos."));
      return;
    }
    if (!title.trim()) {
      Alert.alert(tx("Title required", "Falta el título"), tx("Give your route a title.", "Ponle un título a tu ruta."));
      return;
    }
    setSaving(true);
    try {
      const route = await createRouteFromPath({
        title: title.trim(),
        activity_type: activity,
        path: points.map((c) => [c.longitude, c.latitude]),
        tags,
        is_public: isPublic,
      });
      router.replace(`/route/${route.id}`);
    } catch (e) {
      Alert.alert(tx("Error", "Error"), errorMessage(e, tx("Could not save the route.", "No se pudo guardar la ruta.")));
      setSaving(false);
    }
  }

  return (
    <View style={styles.container}>
      {MAPS_ENABLED ? (
        <MapView
          {...mapThemeProps()}
          style={styles.map}
          onPress={addPoint}
          initialRegion={{
            latitude: 40.4168,
            longitude: -3.7038,
            latitudeDelta: 4,
            longitudeDelta: 4,
          }}
        >
          {points.length > 1 && (
            <Polyline coordinates={points} strokeColor="#bf4e2a" strokeWidth={4} />
          )}
          {points.map((c, i) => (
            <Marker key={i} coordinate={c} />
          ))}
        </MapView>
      ) : (
        <MapUnavailable
          style={styles.map}
          message="Drawing a route needs maps, which aren't available in this build."
        />
      )}

      <ScrollView
        style={styles.panel}
        contentContainerStyle={styles.panelContent}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.hint}>
          {tx("Tap the map to draw. Drawn routes have no elevation data.", "Toca el mapa para dibujar. Las rutas dibujadas no tienen alturas.")}
        </Text>
        <View style={styles.row}>
          <Text style={styles.count}>{points.length === 1 ? tx("1 point", "1 punto") : tx(`${points.length} points`, `${points.length} puntos`)}</Text>
          <Pressable accessibilityRole="button" onPress={() => setPoints((p) => p.slice(0, -1))} disabled={!points.length}>
            <Text style={[styles.action, !points.length && { opacity: 0.35 }]}>{tx("Undo", "Deshacer")}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setPoints([])} disabled={!points.length}>
            <Text style={[styles.action, !points.length && { opacity: 0.35 }]}>{tx("Clear", "Borrar")}</Text>
          </Pressable>
        </View>
        <TextInput
          style={styles.input}
          placeholder={tx("Route title", "Título de la ruta")}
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
              accessibilityLabel={tx(`Activity: ${label}`, `Actividad: ${label}`)}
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
        <Pressable accessibilityRole="button" style={[styles.save, points.length < 2 && { opacity: 0.45 }]} onPress={save} disabled={saving || points.length < 2}>
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveText}>{tx("Save route", "Guardar ruta")}</Text>
          )}
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  map: { flex: 1 },
  panel: { maxHeight: "55%", borderTopWidth: 1, borderTopColor: "#e8dfd2" },
  panelContent: { padding: 14, gap: 10 },
  hint: { fontSize: 13, color: "#746a5e" },
  row: { flexDirection: "row", alignItems: "center", gap: 16 },
  count: { flex: 1, color: "#5f574d" },
  action: { color: "#bf4e2a", fontWeight: "600" },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: "#e8dfd2",
    borderRadius: 10,
    paddingHorizontal: 12,
    color: "#22201d",
  },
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
