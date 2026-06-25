import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import MapView, { Marker, Polyline, type Region } from "react-native-maps";

import { getRoute } from "@/lib/api";
import { formatDistance, formatDuration } from "@/lib/format";
import { DIFFICULTY_LABELS, type RouteDetail } from "@/lib/types";

export default function RouteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [route, setRoute] = useState<RouteDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getRoute(id)
      .then(setRoute)
      .catch(() => setRoute(null))
      .finally(() => setLoading(false));
  }, [id]);

  const coords = useMemo(
    () =>
      route?.path.coordinates.map(([lng, lat]) => ({
        latitude: lat,
        longitude: lng,
      })) ?? [],
    [route]
  );

  const region = useMemo<Region | undefined>(() => {
    if (coords.length === 0) return undefined;
    const lats = coords.map((c) => c.latitude);
    const lngs = coords.map((c) => c.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.4, 0.01),
      longitudeDelta: Math.max((maxLng - minLng) * 1.4, 0.01),
    };
  }, [coords]);

  if (loading) {
    return <ActivityIndicator style={{ flex: 1 }} color="#15803d" />;
  }
  if (!route) {
    return (
      <View style={styles.center}>
        <Text>Route not found.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 24 }}>
      <Stack.Screen options={{ title: route.title }} />
      {region && (
        <MapView style={styles.map} initialRegion={region}>
          <Polyline coordinates={coords} strokeColor="#15803d" strokeWidth={4} />
          {coords.length > 0 && <Marker coordinate={coords[0]} title="Start" />}
        </MapView>
      )}
      <View style={styles.content}>
        <Text style={styles.title}>{route.title}</Text>
        <Text style={styles.author}>by {route.user}</Text>

        <View style={styles.statsRow}>
          <Stat icon="navigate-outline" label="Distance" value={formatDistance(route.distance_km)} />
          <Stat icon="trending-up-outline" label="Elevation" value={`${route.elevation_gain_m} m`} />
          <Stat icon="time-outline" label="Duration" value={formatDuration(route.duration_min)} />
          <Stat
            icon="speedometer-outline"
            label="Difficulty"
            value={DIFFICULTY_LABELS[route.difficulty] ?? route.difficulty}
          />
        </View>

        {route.description ? (
          <Text style={styles.description}>{route.description}</Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={18} color="#15803d" />
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  map: { width: "100%", height: 280 },
  content: { padding: 16, gap: 6 },
  title: { fontSize: 22, fontWeight: "800", color: "#111827" },
  author: { color: "#6b7280" },
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 10 },
  stat: {
    flexGrow: 1,
    minWidth: "45%",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 10,
    padding: 10,
  },
  statLabel: { fontSize: 12, color: "#6b7280", marginTop: 2 },
  statValue: { fontSize: 16, fontWeight: "700", color: "#111827" },
  description: { marginTop: 12, fontSize: 14, lineHeight: 20, color: "#374151" },
});
