import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Marker, Polyline } from "react-native-maps";

import type { LatLng } from "@/lib/gpx";
import { tx } from "@/lib/i18n";
import { legend, TONE_COLOR, type MapSpot, type TrailMapLayer, type Tone } from "@/lib/trailMap";
import { cachedTrailInfo, trailInfo, type TrailInfo } from "@/lib/trailPois";

const ICON: Record<MapSpot["kind"], keyof typeof Ionicons.glyphMap> = {
  water: "water",
  cattleGrid: "grid",
  stile: "git-commit",
  ladder: "reorder-four",
  ford: "swap-horizontal",
};

export interface DogLayerPick {
  title: string;
  description: string;
  tone: Tone;
}

/** What OSM says along the route (one shared, cached query; see trailPois). */
export function useTrailInfo(routeId: string | number, track: LatLng[], enabled: boolean): TrailInfo | undefined {
  const [info, setInfo] = useState<TrailInfo | undefined>(() => cachedTrailInfo(routeId));
  const ready = enabled && track.length > 1;
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    trailInfo(routeId, track)
      .then((got) => alive && setInfo(got))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
    // The track is the route's: it only matters that there is one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeId, ready]);
  return info;
}

function SpotMarker({ spot, onPick }: { spot: MapSpot; onPick?: (p: DogLayerPick) => void }) {
  // Android rasterises custom markers once: track changes briefly (see ArrowMarker).
  const [track, setTrack] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setTrack(false), 900);
    return () => clearTimeout(t);
  }, []);
  return (
    <Marker
      coordinate={{ latitude: spot.lat, longitude: spot.lng }}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={track}
      title={onPick ? undefined : spot.title}
      description={onPick ? undefined : spot.body}
      onPress={
        onPick
          ? (e: { stopPropagation?: () => void }) => {
              e.stopPropagation?.();
              onPick({ title: spot.title, description: spot.body, tone: spot.tone });
            }
          : undefined
      }
    >
      <View style={styles.spotWrap}>
        <View style={[styles.spot, { backgroundColor: TONE_COLOR[spot.tone] }]}>
          <Ionicons name={ICON[spot.kind]} size={13} color="#fff" />
        </View>
      </View>
    </Marker>
  );
}

/** Water, spots a dog can't pass and coloured stretches, drawn on a route map. */
export function TrailDogLayer({ layer, onPick }: { layer: TrailMapLayer; onPick?: (p: DogLayerPick) => void }) {
  return (
    <>
      {layer.stretches.map((s) => (
        <Polyline
          key={s.key}
          coordinates={s.coords}
          strokeColor={TONE_COLOR[s.tone]}
          strokeWidth={7}
          lineCap="round"
          zIndex={3}
          tappable={!!onPick}
          onPress={onPick ? () => onPick({ title: s.title, description: s.body, tone: s.tone }) : undefined}
        />
      ))}
      {layer.spots.map((s) => (
        <SpotMarker key={s.key} spot={s} onPick={onPick} />
      ))}
    </>
  );
}

/** Paw button that shows/hides the layer, with the colours this route uses. */
export function DogLayerToggle({
  layer,
  on,
  onToggle,
  style,
}: {
  layer: TrailMapLayer;
  on: boolean;
  onToggle: () => void;
  style?: object;
}) {
  const items = legend(layer);
  if (!layer.spots.length && !layer.stretches.length) return null;
  return (
    <View style={[styles.toggleWrap, style]} pointerEvents="box-none">
      <Pressable
        onPress={onToggle}
        style={[styles.toggle, on && styles.toggleOn]}
        accessibilityRole="switch"
        accessibilityState={{ checked: on }}
        accessibilityLabel={tx("Dogs layer", "Capa para perros")}
      >
        <Ionicons name="paw" size={16} color={on ? "#f6f1e9" : "#22201d"} />
        <Text style={[styles.toggleText, on && styles.toggleTextOn]}>{tx("Dogs", "Perros")}</Text>
      </Pressable>
      {on && (
        <View style={styles.legend}>
          {items.map((it) => (
            <View key={it.tone} style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: TONE_COLOR[it.tone] }]} />
              <Text style={styles.legendText}>{it.label}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  spotWrap: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  spot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  toggleWrap: { position: "absolute", alignItems: "flex-start", gap: 6 },
  toggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#fff",
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  toggleOn: { backgroundColor: "#22201d" },
  toggleText: { fontWeight: "800", color: "#22201d" },
  toggleTextOn: { color: "#f6f1e9" },
  legend: {
    backgroundColor: "rgba(255,255,255,0.94)",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
  },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 14, height: 5, borderRadius: 3 },
  legendText: { fontSize: 12, fontWeight: "700", color: "#22201d" },
});
