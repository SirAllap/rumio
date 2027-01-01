import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import MapView, { Circle, Heatmap, type Region } from "react-native-maps";

import { mapThemeProps } from "@/lib/mapStyle";
import { getHeatmap } from "@/lib/api";
import { MAPS_ENABLED } from "@/lib/maps";
import { MapUnavailable } from "@/components/MapUnavailable";
import type { HeatPoint } from "@/lib/types";
import { tx } from "@/lib/i18n";

// Fallback view centre when there are no points yet (central Spain).
const DEFAULT_REGION: Region = {
  latitude: 40.4168,
  longitude: -3.7038,
  latitudeDelta: 8,
  longitudeDelta: 8,
};

// iOS (Apple Maps) doesn't support the native heatmap overlay, so we draw the
// busiest cells as translucent circles instead. Cap for rendering performance.
const MAX_CIRCLES = 600;

export default function HeatmapScreen() {
  const [points, setPoints] = useState<HeatPoint[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    getHeatmap()
      .then((p) => active && setPoints(p))
      .catch(() => active && setError(true));
    return () => {
      active = false;
    };
  }, []);

  const region = useMemo<Region>(() => {
    if (!points || points.length === 0) return DEFAULT_REGION;
    // Single-pass min/max — avoids overflowing the JS argument/stack limit by
    // spreading a large point array into Math.min/max.
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const [lat, lng] of points) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.3, 0.5),
      longitudeDelta: Math.max((maxLng - minLng) * 1.3, 0.5),
    };
  }, [points]);

  const weighted = useMemo(
    () => (points ?? []).map(([latitude, longitude, weight]) => ({ latitude, longitude, weight })),
    [points],
  );

  const circles = useMemo(() => {
    if (!points) return [];
    const maxWeight = points.reduce((m, p) => Math.max(m, p[2]), 1);
    return [...points]
      .sort((a, b) => b[2] - a[2])
      .slice(0, MAX_CIRCLES)
      .map(([latitude, longitude, weight], i) => ({
        key: `${latitude},${longitude},${i}`,
        latitude,
        longitude,
        // Heavier cells render larger and more opaque.
        radius: 400 + (weight / maxWeight) * 1600,
        opacity: 0.15 + (weight / maxWeight) * 0.4,
      }));
  }, [points]);

  if (error) {
    return (
      <View style={styles.center}>
        <Ionicons name="cloud-offline-outline" size={36} color="#a39787" />
        <Text style={styles.muted}>{tx("Couldn't load the map.", "No se pudo cargar el mapa.")}</Text>
        <Pressable accessibilityRole="button"
          style={styles.retry}
          onPress={() => {
            setError(false);
            setPoints(null);
            getHeatmap().then(setPoints).catch(() => setError(true));
          }}
        >
          <Text style={styles.retryText}>{tx("Retry", "Reintentar")}</Text>
        </Pressable>
      </View>
    );
  }

  if (!points) {
    return <ActivityIndicator style={{ flex: 1 }} color="#bf4e2a" />;
  }

  if (!MAPS_ENABLED) {
    return <MapUnavailable style={{ flex: 1 }} />;
  }

  return (
    <View style={styles.container}>
      <MapView style={styles.map} initialRegion={region} {...mapThemeProps()}>
        {Platform.OS === "android" && weighted.length > 0 ? (
          <Heatmap
            points={weighted}
            radius={50}
            opacity={0.75}
            gradient={{
              colors: ["#efc9b5", "#e07a52", "#bf4e2a", "#f59e0b", "#dc2626"],
              startPoints: [0.05, 0.25, 0.5, 0.75, 1],
              colorMapSize: 256,
            }}
          />
        ) : (
          circles.map((c) => (
            <Circle
              key={c.key}
              center={{ latitude: c.latitude, longitude: c.longitude }}
              radius={c.radius}
              strokeWidth={0}
              fillColor={`rgba(191,78,42,${c.opacity})`}
            />
          ))
        )}
      </MapView>
      <View style={styles.legend}>
        <Ionicons name="flame" size={16} color="#dc2626" />
        <Text style={styles.legendText}>
          {points.length === 0
            ? tx("No public routes to map yet.", "Aún no hay rutas públicas en el mapa.")
            : tx("Popular trailheads across the community", "Inicios de ruta más populares de la comunidad")}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
  map: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  muted: { color: "#746a5e" },
  legend: {
    position: "absolute",
    bottom: 16,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.95)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#e8dfd2",
  },
  legendText: { color: "#423c35", fontSize: 13, fontWeight: "600" },
  retry: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#bf4e2a",
  },
  retryText: { color: "#fff", fontWeight: "700" },
});
