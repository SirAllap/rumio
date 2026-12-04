import { useRouter } from "expo-router";
import * as Location from "expo-location";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { LocateButton } from "@/components/LocateButton";
import { MapLayerButton } from "@/components/MapLayerButton";
import { googleMapType, useMapLayer } from "@/lib/mapLayer";
import MapView, { Marker, type Region } from "react-native-maps";

import { mapThemeProps } from "@/lib/mapStyle";
import { formatDistance } from "@/lib/format";
import { MAPS_ENABLED } from "@/lib/maps";
import { MapUnavailable } from "@/components/MapUnavailable";
import { DIFFICULTY_LABELS, type RouteListItem } from "@/lib/types";
import { tx } from "@/lib/i18n";

// Central Spain — matches the recording screen's fallback.
const DEFAULT_REGION: Region = {
  latitude: 40.4168,
  longitude: -3.7038,
  latitudeDelta: 4,
  longitudeDelta: 4,
};

/** Map of route start points; tapping a pin's callout opens the route. */
export function RoutesMap({ routes }: { routes: RouteListItem[] }) {
  const router = useRouter();
  const mapLayer = useMapLayer();
  const mapRef = useRef<MapView | null>(null);
  const [located, setLocated] = useState(false);

  const pins = useMemo(
    () =>
      routes
        .filter((r) => r.start_point)
        .map((r) => ({
          id: r.id,
          title: r.title,
          subtitle: `${formatDistance(r.distance_km)} · ${
            DIFFICULTY_LABELS[r.difficulty] ?? r.difficulty
          }`,
          latitude: r.start_point!.coordinates[1],
          longitude: r.start_point!.coordinates[0],
        })),
    [routes],
  );

  const region = useMemo<Region>(() => {
    if (pins.length === 0) return DEFAULT_REGION;
    // Single-pass min/max — avoids spreading the pin array into Math.min/max.
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of pins) {
      if (p.latitude < minLat) minLat = p.latitude;
      if (p.latitude > maxLat) maxLat = p.latitude;
      if (p.longitude < minLng) minLng = p.longitude;
      if (p.longitude > maxLng) maxLng = p.longitude;
    }
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max((maxLat - minLat) * 1.4, 0.05),
      longitudeDelta: Math.max((maxLng - minLng) * 1.4, 0.05),
    };
  }, [pins]);

  // Recenter on the user once, if they've already granted location (don't
  // prompt here — recording is the place that asks).
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status !== "granted") return;
        const loc = await Location.getLastKnownPositionAsync();
        if (!active || !loc) return;
        setLocated(true);
        mapRef.current?.animateToRegion(
          {
            latitude: loc.coords.latitude,
            longitude: loc.coords.longitude,
            latitudeDelta: 0.2,
            longitudeDelta: 0.2,
          },
          600,
        );
      } catch {
        /* location unavailable — leave the map at its default region */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!MAPS_ENABLED) {
    return <MapUnavailable style={{ flex: 1 }} />;
  }

  return (
    <View style={styles.container}>
      <MapView
        {...mapThemeProps()}
        mapType={googleMapType(mapLayer)}
        ref={mapRef}
        style={styles.map}
        initialRegion={region}
        showsUserLocation={located}
        showsMyLocationButton={false}
        toolbarEnabled={false}
      >
        {pins.map((p) => (
          <Marker
            key={p.id}
            coordinate={{ latitude: p.latitude, longitude: p.longitude }}
            title={p.title}
            description={p.subtitle}
            onCalloutPress={() => router.push(`/route/${p.id}`)}
          />
        ))}
      </MapView>
      <MapLayerButton style={{ bottom: 16, right: 12 }} />
      <LocateButton mapRef={mapRef} style={{ bottom: 70, right: 12 }} />
      {pins.length === 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{tx("No mapped routes in this view", "No hay rutas en esta zona del mapa")}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  badge: {
    position: "absolute",
    top: 12,
    alignSelf: "center",
    backgroundColor: "rgba(255,255,255,0.95)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#e8dfd2",
  },
  badgeText: { color: "#423c35", fontSize: 13, fontWeight: "600" },
});
