import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import * as Location from "expo-location";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";

import { createRoute, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDistance } from "@/lib/format";
import { buildGpx, haversine, type TrackPoint } from "@/lib/gpx";
import { ACTIVITY_LABELS } from "@/lib/types";

type Coord = { latitude: number; longitude: number };

// GPS fixes with an accuracy radius worse than this (metres) are discarded.
const GPS_ACCURACY_LIMIT_M = 50;

export default function RecordScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const [recording, setRecording] = useState(false);
  const [points, setPoints] = useState<TrackPoint[]>([]);
  const [distanceM, setDistanceM] = useState(0);
  const [coords, setCoords] = useState<Coord[]>([]);
  const [title, setTitle] = useState("");
  const [activity, setActivity] = useState("hiking");
  const [uploading, setUploading] = useState(false);

  const sub = useRef<Location.LocationSubscription | null>(null);
  const lastCoord = useRef<Coord | null>(null);

  useEffect(() => () => sub.current?.remove(), []);

  async function start() {
    const { status, canAskAgain } =
      await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") {
      if (canAskAgain) {
        Alert.alert(
          "Permission needed",
          "Location access is required to record a route."
        );
      } else {
        // Permanently denied: the OS won't show the prompt again, so send the
        // user to the app settings to enable it manually.
        Alert.alert(
          "Location is off",
          "Enable location access for Rumio in Settings to record a route.",
          [
            { text: "Not now", style: "cancel" },
            { text: "Open settings", onPress: () => Linking.openSettings() },
          ]
        );
      }
      return;
    }
    setPoints([]);
    setCoords([]);
    setDistanceM(0);
    lastCoord.current = null;
    setRecording(true);

    sub.current = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 5, timeInterval: 2000 },
      (loc) => {
        // Drop noisy fixes: a large accuracy radius means the position is
        // unreliable and would inflate distance with GPS jitter.
        if (loc.coords.accuracy != null && loc.coords.accuracy > GPS_ACCURACY_LIMIT_M) {
          return;
        }
        const c = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
        if (lastCoord.current) setDistanceM((d) => d + haversine(lastCoord.current!, c));
        lastCoord.current = c;
        setCoords((prev) => [...prev, c]);
        setPoints((prev) => [
          ...prev,
          {
            latitude: c.latitude,
            longitude: c.longitude,
            altitude: loc.coords.altitude,
            timestamp: loc.timestamp,
          },
        ]);
      }
    );
  }

  function stop() {
    sub.current?.remove();
    sub.current = null;
    setRecording(false);
  }

  function discard() {
    setPoints([]);
    setCoords([]);
    setDistanceM(0);
  }

  async function upload() {
    if (points.length < 2) {
      Alert.alert("Not enough data", "Record at least a few seconds of movement.");
      return;
    }
    if (!title.trim()) {
      Alert.alert("Title required", "Give your route a title.");
      return;
    }
    setUploading(true);
    const gpx = buildGpx(points, title.trim());
    const file = new File(Paths.cache, `rumio-${Date.now()}.gpx`);
    try {
      file.create();
      file.write(gpx);

      const form = new FormData();
      // React Native's FormData accepts a file descriptor object.
      form.append("gpx_file", {
        uri: file.uri,
        name: "recording.gpx",
        type: "application/gpx+xml",
      } as unknown as Blob);
      form.append("title", title.trim());
      form.append("activity_type", activity);

      const route = await createRoute(form);
      discard();
      setTitle("");
      router.push(`/route/${route.id}`);
    } catch (err) {
      Alert.alert(
        "Upload failed",
        errorMessage(err, "Could not save the route. Check your connection.")
      );
    } finally {
      // Always remove the temporary GPX from the cache, success or not.
      try {
        file.delete();
      } catch {
        /* file may not exist if creation failed */
      }
      setUploading(false);
    }
  }

  if (!user) {
    return (
      <View style={styles.center}>
        <Ionicons name="lock-closed-outline" size={40} color="#9ca3af" />
        <Text style={styles.gateText}>Log in to record and upload routes.</Text>
        <Pressable style={styles.primaryBtn} onPress={() => router.push("/login")}>
          <Text style={styles.primaryBtnText}>Log in</Text>
        </Pressable>
      </View>
    );
  }

  const stopped = !recording && points.length > 0;

  return (
    <View style={styles.container}>
      <MapView
        style={styles.map}
        showsUserLocation
        followsUserLocation={recording}
        initialRegion={{
          latitude: coords[0]?.latitude ?? 40.4168,
          longitude: coords[0]?.longitude ?? -3.7038,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        }}
      >
        <Polyline coordinates={coords} strokeColor="#15803d" strokeWidth={4} />
        {coords.length > 0 && <Marker coordinate={coords[coords.length - 1]} />}
      </MapView>

      <View style={styles.panel}>
        <View style={styles.metrics}>
          <View>
            <Text style={styles.metricLabel}>Distance</Text>
            <Text style={styles.metricValue}>{formatDistance(distanceM / 1000)}</Text>
          </View>
          <View>
            <Text style={styles.metricLabel}>Points</Text>
            <Text style={styles.metricValue}>{points.length}</Text>
          </View>
        </View>

        {!recording && points.length === 0 && (
          <>
            <Pressable style={styles.primaryBtn} onPress={start}>
              <Ionicons name="play" size={18} color="#fff" />
              <Text style={styles.primaryBtnText}>Start recording</Text>
            </Pressable>
            <Pressable onPress={() => router.push("/planner")}>
              <Text style={styles.planLink}>Or plan a route on the map</Text>
            </Pressable>
          </>
        )}

        {recording && (
          <Pressable style={[styles.primaryBtn, styles.stopBtn]} onPress={stop}>
            <Ionicons name="stop" size={18} color="#fff" />
            <Text style={styles.primaryBtnText}>Stop</Text>
          </Pressable>
        )}

        {stopped && (
          <View style={styles.form}>
            <TextInput
              style={styles.input}
              placeholder="Route title"
              value={title}
              onChangeText={setTitle}
            />
            <View style={styles.activityRow}>
              {Object.entries(ACTIVITY_LABELS).map(([key, label]) => (
                <Pressable
                  key={key}
                  onPress={() => setActivity(key)}
                  style={[styles.chip, activity === key && styles.chipActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: activity === key }}
                  accessibilityLabel={`Activity: ${label}`}
                >
                  <Text style={[styles.chipText, activity === key && styles.chipTextActive]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable style={styles.primaryBtn} onPress={upload} disabled={uploading}>
              {uploading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Ionicons name="cloud-upload-outline" size={18} color="#fff" />
                  <Text style={styles.primaryBtnText}>Upload route</Text>
                </>
              )}
            </Pressable>
            <Pressable onPress={discard}>
              <Text style={styles.discard}>Discard</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  gateText: { color: "#4b5563", fontSize: 16, textAlign: "center" },
  map: { flex: 1 },
  panel: { padding: 16, gap: 12, borderTopWidth: 1, borderTopColor: "#e5e7eb" },
  metrics: { flexDirection: "row", justifyContent: "space-around" },
  metricLabel: { fontSize: 12, color: "#6b7280", textAlign: "center" },
  metricValue: { fontSize: 22, fontWeight: "800", color: "#111827", textAlign: "center" },
  primaryBtn: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#15803d",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  stopBtn: { backgroundColor: "#dc2626" },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  planLink: { color: "#15803d", fontWeight: "600", textAlign: "center", paddingVertical: 8 },
  form: { gap: 10 },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  activityRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
  discard: { textAlign: "center", color: "#dc2626", paddingVertical: 6 },
});
